using System;
using System.Collections.Concurrent;
using Microsoft.Win32;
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
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyInformationalVersion("1.3.0")]

internal static class Mixia {
    [STAThread]
    private static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool quit = Array.IndexOf(args, "--quit") >= 0;
        bool lockOnly = Array.IndexOf(args, "--lock") >= 0;
        bool silent = Array.IndexOf(args, "--no-browser") >= 0;
        try {
            bool first;
            using (var instance = new Mutex(true, @"Local\Mixia.Vault.Windows", out first))
            using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Mixia.Vault.Open"))
            using (var seal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Mixia.Vault.Lock"))
            using (var stop = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Mixia.Vault.Stop")) {
                if (!first) {
                    if (quit) stop.Set();
                    else if (lockOnly) seal.Set();
                    else if (!silent) open.Set();
                    return;
                }
                if (quit || lockOnly) return;
                try {
                    string launch;
                    var portable = Portable.Locate(Application.ExecutablePath, out launch);
                    if (launch != null) DesktopUpdate.RestartPath = launch;
                    else using (var tray = new Tray(open, stop, seal, silent, portable)) Application.Run(tray);
                } finally {
                    instance.ReleaseMutex();
                }
            }
            if (DesktopUpdate.RestartPath != null) {
                Process.Start(new ProcessStartInfo(DesktopUpdate.RestartPath, silent ? "--no-browser" : "") {
                    WorkingDirectory = Path.GetDirectoryName(DesktopUpdate.RestartPath), UseShellExecute = true
                });
            }
        } catch (VaultException e) {
            MessageBox.Show(e.Message, "密匣", MessageBoxButtons.OK, MessageBoxIcon.Information);
        } catch (Exception) {
            MessageBox.Show("无法启动密匣。请确认程序所在目录可写、空间充足，并已退出旧版。", "密匣", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}

internal sealed class VaultException : Exception {
    internal VaultException(string message) : base(message) {}
}

internal sealed class Tray : ApplicationContext {
    private readonly EventWaitHandle open, stop, seal;
    private readonly NotifyIcon icon;
    private readonly Icon logo;
    private readonly ContextMenuStrip menu = new ContextMenuStrip();
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    private readonly string home, data, database;
    private readonly Portable portable;
    private readonly ConcurrentQueue<string> messages = new ConcurrentQueue<string>();
    private readonly ToolStripMenuItem timeout = new ToolStripMenuItem("自动锁定");
    private readonly int[] durations = { 5, 15, 30, 60, 120 };
    private int minutes = 30;
    private string runtime;
    private VaultWindow window;
    private bool useBrowser;
    private volatile bool busy;
    private readonly Process child = new Process();
    private bool launch, started, exiting;
    private volatile string url;
    private DateTime deadline;

    internal Tray(EventWaitHandle open, EventWaitHandle stop, EventWaitHandle seal, bool silent, Portable portable) {
        this.open = open;
        this.stop = stop;
        this.seal = seal;
        launch = !silent;
        this.portable = portable;
        string legacy = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), "Mixia");
        portable.Initialize(legacy, Portable.Confirm);
        home = portable.Config;
        database = portable.Database;
        data = Path.GetDirectoryName(database);
        if (File.Exists(database)) {
            // Older BAT releases do not know about our named pipe.
            try { using (File.Open(database, FileMode.Open, FileAccess.Read, FileShare.None)) {} }
            catch (IOException) { throw new VaultException(BusyMessage); }
        }
        string preference = Path.Combine(home, "timeout.txt");
        int saved;
        if (File.Exists(preference) && Int32.TryParse(File.ReadAllText(preference), out saved)
            && Array.IndexOf(durations, saved) >= 0) minutes = saved;
        logo = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        menu.Items.Add("打开密匣", null, delegate { launch = true; });
        menu.Items.Add("立即锁定", null, delegate { Lock(); });
        foreach (int value in durations) {
            var item = new ToolStripMenuItem(value < 60 ? value + " 分钟" : (value / 60) + " 小时");
            item.Checked = value == minutes;
            item.Click += delegate {
                try { File.WriteAllText(preference, value.ToString()); }
                catch { MessageBox.Show("无法保存自动锁定时间。", "密匣"); return; }
                minutes = value;
                foreach (ToolStripMenuItem option in timeout.DropDownItems) option.Checked = option == item;
                if (started) Send("timeout " + minutes);
            };
            timeout.DropDownItems.Add(item);
        }
        menu.Items.Add(timeout);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, delegate { ExitThread(); });
        icon = new NotifyIcon {
            Icon = logo, Visible = true, Text = "密匣 · 正在准备本地服务", ContextMenuStrip = menu
        };
        icon.MouseClick += delegate(object sender, MouseEventArgs e) {
            if (e.Button == MouseButtons.Left) launch = true;
        };
        SystemEvents.SessionSwitch += SessionChanged;
        SystemEvents.PowerModeChanged += PowerChanged;
        timer.Interval = 200;
        timer.Tick += Tick;
        timer.Start();
    }

    // Publish only a fully unpacked runtime. Versions share the data directory, never the code.
    private string Prepare() {
        string cache = Path.Combine(portable.Root, "runtime");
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
        runtime = Prepare();
        // The single EXE unpacks bindings outside the CLR's application directory.
        AppDomain.CurrentDomain.AssemblyResolve += delegate(object sender, ResolveEventArgs args) {
            var name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.WinForms" && name != "Microsoft.Web.WebView2.Core") return null;
            return Assembly.LoadFrom(Path.Combine(runtime, name + ".dll"));
        };
        var info = new ProcessStartInfo(Path.Combine(runtime, "node.exe"), "desktop.cjs") {
            WorkingDirectory = runtime, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (string name in new string[] { "NODE_OPTIONS", "NODE_PATH", "NODE_COMPILE_CACHE", "PUBLIC_ORIGIN", "LOCK_TIMEOUT_MIN" })
            info.EnvironmentVariables.Remove(name);
        info.EnvironmentVariables["NODE_ENV"] = "production";
        info.EnvironmentVariables["HOST"] = "127.0.0.1";
        info.EnvironmentVariables["PORT"] = "17331";
        info.EnvironmentVariables["DB_PATH"] = database;
        info.EnvironmentVariables["LOCK_TIMEOUT_MIN"] = minutes.ToString();
        info.EnvironmentVariables.Remove("MIXIA_EXISTING_DB");
        if (File.Exists(database) || portable.Existing)
            info.EnvironmentVariables["MIXIA_EXISTING_DB"] = "1";
        child.StartInfo = info;
        child.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            const string prefix = "MIXIA_READY ";
            int port;
            if (e.Data != null && e.Data.StartsWith(prefix, StringComparison.Ordinal)
                && Int32.TryParse(e.Data.Substring(prefix.Length), out port) && port > 0 && port <= 65535)
                url = "http://127.0.0.1:" + port + "/";
            else if (e.Data == "MIXIA_BUSY") busy = true;
            else if (e.Data == "MIXIA_SHOW" || e.Data == "MIXIA_SHOW_LOCKED" || e.Data == "MIXIA_LOCKED")
                messages.Enqueue(e.Data);
        };
        // Drain stderr without recording backend output or credentials on disk.
        child.ErrorDataReceived += delegate { };
        child.Start();
        started = true;
        deadline = DateTime.UtcNow.AddSeconds(60);
        child.BeginOutputReadLine();
        child.BeginErrorReadLine();
    }

    private const string BusyMessage = "账号库正在使用或暂时无法独占。请先关闭网页版的启动窗口，或从托盘退出旧版，再重新打开密匣。";

    private void Send(string command) {
        try { child.StandardInput.WriteLine(command); }
        catch (IOException) { ExitThread(); }
    }

    private void SessionChanged(object sender, SessionSwitchEventArgs e) {
        if (e.Reason == SessionSwitchReason.SessionLock || e.Reason == SessionSwitchReason.RemoteDisconnect
            || e.Reason == SessionSwitchReason.ConsoleDisconnect) seal.Set();
    }

    private void PowerChanged(object sender, PowerModeChangedEventArgs e) {
        if (e.Mode == PowerModes.Suspend) seal.Set();
    }

    private void Discard() {
        if (window == null) return;
        window.SavePosition();
        window.Dispose();
        window = null;
    }

    private void Lock() {
        if (exiting) return;
        launch = false;
        Discard();
        if (started) Send("lock");
    }

    private void Fallback() {
        Discard();
        if (MessageBox.Show("无法启动内置浏览器。请安装或更新 Microsoft Edge WebView2 运行时。是否临时使用默认浏览器？",
            "密匣", MessageBoxButtons.YesNo, MessageBoxIcon.Information) != DialogResult.Yes) {
            ExitThread();
            return;
        }
        useBrowser = true;
        ShellOpen(url);
    }

    private void Present(bool locked) {
        if (useBrowser) { ShellOpen(url); return; }
        try {
            if (locked && window != null && (!window.Visible || window.WindowState == FormWindowState.Minimized)) Discard();
            if (window == null) {
                window = new VaultWindow(url, home, runtime, logo, Fallback, delegate { ShellOpen(data); });
                window.ChangeBackupLocation = Send;
            }
            window.Present();
        } catch { Fallback(); }
    }

    private void Tick(object sender, EventArgs args) {
        if (exiting) return;
        if (DesktopUpdate.RestartPath != null || stop.WaitOne(0)) { ExitThread(); return; }
        if (open.WaitOne(0)) launch = true;
        if (seal.WaitOne(0)) Lock();
        try {
            if (!started) StartService();
            if (child.HasExited || (url == null && DateTime.UtcNow > deadline))
                throw new InvalidOperationException();
            if (url == null) return;
            if (timer.Interval != 150) {
                if (!portable.Existing) File.WriteAllText(portable.Marker, "1");
                timer.Interval = 150;
                icon.Text = "密匣 · 单击打开，右键退出";
            }
            string message;
            while (!exiting && messages.TryDequeue(out message)) {
                if (message == "MIXIA_LOCKED") {
                    if (window != null) {
                        if (!window.Visible) Discard();
                        else window.ResetSession();
                    }
                } else Present(message == "MIXIA_SHOW_LOCKED");
            }
            if (launch && !exiting) { launch = false; Send("show"); }
        } catch (Exception) {
            timer.Stop();
            Discard();
            MessageBox.Show(busy ? BusyMessage : "本地服务未能启动或意外停止。请退出密匣，检查磁盘空间和写入权限。如需重新解包，可移走 密匣目录中的 runtime 文件夹。请保留 data 和 config 文件夹。", "密匣", MessageBoxButtons.OK, MessageBoxIcon.Error);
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
        if (exiting) return;
        exiting = true;
        SystemEvents.SessionSwitch -= SessionChanged;
        SystemEvents.PowerModeChanged -= PowerChanged;
        Discard();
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
