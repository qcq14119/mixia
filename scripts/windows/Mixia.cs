using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("密匣")]
[assembly: AssemblyProduct("Mixia · 密匣")]
[assembly: AssemblyDescription("个人账号与项目管理")]
[assembly: AssemblyVersion("1.0.3.0")]

internal static class Mixia {
    [STAThread]
    private static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool quit = Array.IndexOf(args, "--quit") >= 0;
        bool silent = Array.IndexOf(args, "--no-browser") >= 0;
        try {
            bool first;
            using (var instance = new Mutex(true, @"Local\Mixia.Vault.Windows", out first))
            using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Mixia.Vault.Open"))
            using (var stop = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Mixia.Vault.Stop")) {
                if (!first) {
                    if (quit) stop.Set();
                    else if (!silent) open.Set();
                    return;
                }
                if (quit) return;
                try {
                    using (var tray = new Tray(open, stop, silent)) Application.Run(tray);
                } finally {
                    instance.ReleaseMutex();
                }
            }
        } catch (Exception) {
            MessageBox.Show("无法启动密匣。请检查当前用户的本地目录权限和可用磁盘空间。", "密匣", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}

internal sealed class Tray : ApplicationContext {
    private readonly EventWaitHandle open, stop;
    private readonly NotifyIcon icon;
    private readonly Icon logo;
    private readonly ContextMenuStrip menu = new ContextMenuStrip();
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    private readonly string home, data;
    private readonly Process child = new Process();
    private bool launch, started, exiting;
    private volatile string url;
    private DateTime deadline;

    internal Tray(EventWaitHandle open, EventWaitHandle stop, bool silent) {
        this.open = open;
        this.stop = stop;
        launch = !silent;
        home = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), "Mixia");
        data = Path.Combine(home, "data");
        Directory.CreateDirectory(data);
        logo = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        menu.Items.Add("打开密匣", null, delegate { launch = true; });
        menu.Items.Add("打开数据目录", null, delegate { ShellOpen(data); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("锁定并退出", null, delegate { ExitThread(); });
        icon = new NotifyIcon {
            Icon = logo, Visible = true, Text = "密匣 · 正在准备本地服务", ContextMenuStrip = menu
        };
        icon.MouseClick += delegate(object sender, MouseEventArgs e) {
            if (e.Button == MouseButtons.Left) launch = true;
        };
        timer.Interval = 200;
        timer.Tick += Tick;
        timer.Start();
    }

    // Publish only a fully unpacked runtime. Versions share the data directory, never the code.
    private string Prepare() {
        string cache = Path.Combine(home, "runtime");
        Directory.CreateDirectory(cache);
        string target = Path.Combine(cache, Payload.Id);
        if (!Directory.Exists(target)) {
            string staging = Path.Combine(cache, Guid.NewGuid().ToString("N"));
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("mixia.zip"))
            using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
                zip.ExtractToDirectory(staging);
            Directory.Move(staging, target);
        }
        return target;
    }

    private void StartService() {
        string runtime = Prepare();
        var info = new ProcessStartInfo(Path.Combine(runtime, "node.exe"), "desktop.cjs") {
            WorkingDirectory = runtime, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (string name in new string[] { "NODE_OPTIONS", "NODE_PATH", "NODE_COMPILE_CACHE", "PUBLIC_ORIGIN", "LOCK_TIMEOUT_MIN" })
            info.EnvironmentVariables.Remove(name);
        info.EnvironmentVariables["NODE_ENV"] = "production";
        info.EnvironmentVariables["HOST"] = "127.0.0.1";
        info.EnvironmentVariables["PORT"] = "17331";
        info.EnvironmentVariables["DB_PATH"] = Path.Combine(data, "accounts.db");
        child.StartInfo = info;
        child.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            const string prefix = "MIXIA_READY ";
            int port;
            if (e.Data != null && e.Data.StartsWith(prefix, StringComparison.Ordinal)
                && Int32.TryParse(e.Data.Substring(prefix.Length), out port) && port > 0 && port <= 65535)
                url = "http://127.0.0.1:" + port + "/";
        };
        // Drain stderr without recording backend output or credentials on disk.
        child.ErrorDataReceived += delegate { };
        child.Start();
        started = true;
        deadline = DateTime.UtcNow.AddSeconds(60);
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
    }

    private void Tick(object sender, EventArgs args) {
        if (exiting) return;
        if (stop.WaitOne(0)) { ExitThread(); return; }
        if (open.WaitOne(0)) launch = true;
        try {
            if (!started) StartService();
            if (child.HasExited || (url == null && DateTime.UtcNow > deadline))
                throw new InvalidOperationException();
            if (url == null) return;
            if (timer.Interval != 500) {
                timer.Interval = 500;
                icon.Text = "密匣 · 单击打开，右键退出";
            }
            if (launch) { launch = false; ShellOpen(url); }
        } catch (Exception) {
            timer.Stop();
            MessageBox.Show("本地服务未能启动或意外停止。请退出密匣，检查磁盘空间和写入权限。如需重新解包，可移走 %LOCALAPPDATA%\\Mixia\\runtime 文件夹。请保留 data 文件夹。", "密匣", MessageBoxButtons.OK, MessageBoxIcon.Error);
            ExitThread();
        }
    }

    private void ShellOpen(string target) {
        try {
            Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        } catch (Exception) {
            MessageBox.Show("请手动打开 " + target, "密匣");
        }
    }

    protected override void ExitThreadCore() {
        exiting = true;
        timer.Stop();
        if (started && !child.HasExited) {
            try {
                child.StandardInput.Close();
                if (!child.WaitForExit(5000)) child.Kill();
            } catch (InvalidOperationException) { }
        }
        icon.Visible = false;
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing) {
        if (disposing) {
            timer.Dispose();
            icon.Dispose();
            menu.Dispose();
            logo.Dispose();
            child.Dispose();
        }
        base.Dispose(disposing);
    }
}
