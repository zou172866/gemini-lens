// Windows x64 launcher. Only the embedded runtime and application are extracted.
// Uses the .NET Framework included in Windows 10/11, without a separate installer.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("Gemini Lens")]
[assembly: AssemblyDescription("Gemini Lens · 本地指纹与能力检测面板")]
[assembly: AssemblyProduct("Gemini Lens")]

internal static class Launcher
{
    const string Name = "Gemini Lens";
    static readonly bool Smoke = Environment.GetEnvironmentVariable("GEMINI_LENS_SMOKE") == "1";
    static readonly string Root = Path.Combine(
        Environment.GetEnvironmentVariable("LOCALAPPDATA") ?? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "GeminiLens");
    static readonly Assembly Self = Assembly.GetExecutingAssembly();

    static string Digest(Stream input) {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
    }
    static string FileDigest(string path) {
        using (var stream = File.OpenRead(path)) return Digest(stream);
    }

    static string Prepare() {
        string manifest;
        using (var reader = new StreamReader(Self.GetManifestResourceStream("files.tsv"), Encoding.UTF8))
            manifest = reader.ReadToEnd();
        string key = Digest(new MemoryStream(Encoding.UTF8.GetBytes(manifest))).Substring(0,20);
        var folder = Path.Combine(Root, "runtime", key);
        Directory.CreateDirectory(folder);
        int index = 0;
        foreach (var row in manifest.Split(new[] {'\n'}, StringSplitOptions.RemoveEmptyEntries)) {
            var fields = row.Split('\t');
            var relative = fields[0].Replace('/','\\');
            string resource = "file" + index++;
            if (fields.Length != 2 || relative.Contains("..") || relative.Contains(":") || Path.IsPathRooted(relative))
                throw new InvalidDataException("文件清单无效，请重新下载。");
            var path = Path.Combine(folder,relative);
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            if (File.Exists(path)) {
                if (FileDigest(path) == fields[1]) continue;
                throw new InvalidDataException("程序缓存校验失败。请关闭面板后移走此缓存文件夹，再重新打开 EXE。\n" + folder);
            }
            var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                using (var gz = new GZipStream(Self.GetManifestResourceStream(resource), CompressionMode.Decompress))
                using (var target = new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None))
                    gz.CopyTo(target);
                if (FileDigest(temp) != fields[1])
                    throw new InvalidDataException("解压文件校验失败，请重新下载。");
                File.Move(temp,path);
            } finally {
                if (File.Exists(temp)) File.Delete(temp);
            }
        }
        return folder;
    }

    static void Open(string target) {
        try { Process.Start(new ProcessStartInfo(target) { UseShellExecute=true }); }
        catch {
            MessageBox.Show("无法自动打开，请手动访问\n" + target, Name);
        }
    }

    static Process Launch(string work) {
        var options = new ProcessStartInfo {
            FileName=Path.Combine(work,"node.exe"),
            Arguments="portable/app.mjs",
            WorkingDirectory=work,
            UseShellExecute=false,
            CreateNoWindow=true,
            RedirectStandardInput=true,
            RedirectStandardOutput=true
        };
        // Do not inherit local Node startup options into the packaged application.
        options.EnvironmentVariables.Remove("NODE_OPTIONS");
        options.EnvironmentVariables.Remove("NODE_PATH");
        return Process.Start(options);
    }

    static void Serve(EventWaitHandle reopen) {
        Directory.CreateDirectory(Root);
        string runtime = Prepare();
        string ready = Path.Combine(Root, "smoke-url.txt");
        using (Process child = Launch(runtime)) {
            try {
                Task<string> firstLine = child.StandardOutput.ReadLineAsync();
                if (!firstLine.Wait(30000)) throw new TimeoutException("等待本地服务启动超时。");
                Uri uri;
                if (!Uri.TryCreate(firstLine.Result, UriKind.Absolute, out uri) ||
                    uri.Scheme != "http" || uri.Host != "127.0.0.1" || uri.Port < 1 ||
                    uri.AbsoluteUri != "http://127.0.0.1:" + uri.Port + "/")
                    throw new InvalidDataException("本地服务启动失败。请检查可用空间、用户目录权限和运行文件。");
                string url = uri.AbsoluteUri;
                {
                    using (var menu = new ContextMenuStrip())
                    using (var icon = Icon.ExtractAssociatedIcon(Self.Location))
                    using (var tray = new NotifyIcon())
                    using (var timer = new System.Windows.Forms.Timer()) {
                        tray.Icon=icon;
                        tray.Text=Name + " · 双击打开面板";
                        tray.ContextMenuStrip=menu;
                        tray.DoubleClick += delegate { Open(url); };
                        menu.Items.Add("打开检测面板",null,delegate { Open(url); });
                        menu.Items.Add("打开历史记录文件夹",null,delegate { Open(Path.Combine(Root,"data")); });
                        menu.Items.Add("查看开源许可",null,delegate { Open(Path.Combine(runtime,"NOTICES.txt")); });
                        menu.Items.Add(new ToolStripSeparator());
                        menu.Items.Add("停止服务并退出",null,delegate { Application.ExitThread(); });
                        timer.Interval=400;
                        timer.Tick += delegate {
                            if (child.HasExited) Application.ExitThread();
                            else if (reopen.WaitOne(0)) {
                                if (Smoke) File.WriteAllText(ready,url);
                                else Open(url);
                            }
                        };
                        tray.Visible=!Smoke;
                        timer.Start();
                        if (Smoke) File.WriteAllText(ready,url);
                        else Open(url);
                        Application.Run();
                        tray.Visible=false;
                    }
                }
                if (child.HasExited && child.ExitCode!=0)
                    throw new Exception("本地服务意外退出。请重新启动。");
            } finally {
                if (!child.HasExited) {
                    try { child.StandardInput.Close(); } catch (IOException) {}
                    if (!child.WaitForExit(6000) && !child.HasExited) child.Kill();
                }
                if (Smoke && File.Exists(ready)) File.Delete(ready);
            }
        }
    }

    [STAThread]
    static int Main() {
        try {
            string id = @"Local\GeminiLens-" + Digest(new MemoryStream(
                Encoding.UTF8.GetBytes(Root.ToUpperInvariant()))).Substring(0,24);
            using (var reopen = new EventWaitHandle(false,EventResetMode.AutoReset,id+"-open"))
            using (var instance = new Mutex(false,id)) {
                bool owner;
                try { owner=instance.WaitOne(0); } catch (AbandonedMutexException) { owner=true; }
                if (!owner) { reopen.Set(); return 0; }
                try {
                    Application.EnableVisualStyles();
                    Serve(reopen);
                } finally { instance.ReleaseMutex(); }
            }
            return 0;
        } catch (Exception e) {
            if (Smoke) Console.Error.WriteLine(e.Message);
            else MessageBox.Show(e.Message,Name,MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}
