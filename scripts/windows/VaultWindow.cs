using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using System.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Created after the launcher has extracted and loaded the pinned WebView2 assemblies.
internal sealed class VaultWindow : Form {
    private readonly string url, home;
    private readonly WebView2 browser = new WebView2();
    private readonly Action fallback, openData;
    private readonly Label status = new Label {
        Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter,
        Text = "正在打开密匣…", ForeColor = Color.DimGray
    };
    internal Action<string> ChangeBackupLocation;
    private bool maximized, maintaining, choosingFolder;
    private readonly UpdateMonitor updates;
    private readonly CancellationTokenSource closing = new CancellationTokenSource();
    private static bool configured;

    internal VaultWindow(string address, string folder, string runtime, Icon logo, Action unavailable, Action openDataDirectory) {
        if (!configured) {
            CoreWebView2Environment.SetLoaderDllFolderPath(runtime);
            configured = true;
        }
        url = address;
        home = folder;
        fallback = unavailable;
        openData = openDataDirectory;
        Icon = logo;
        Text = "密匣";
        BackColor = Color.FromArgb(245, 246, 249);
        var area = Screen.PrimaryScreen.WorkingArea;
        float scale;
        using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) scale = g.DpiX / 96f;
        MinimumSize = new Size((int)(400 * scale), (int)(420 * scale));
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(Math.Min((int)(1340 * scale), area.Width * 95 / 100),
            Math.Min((int)(880 * scale), area.Height * 94 / 100));
        RestorePosition();
        browser.Dock = DockStyle.Fill;
        Controls.Add(browser);
        Controls.Add(status);
        updates = new UpdateMonitor(home, PublishUpdates);
        Shown += Initialize;
    }

    private async void Initialize(object sender, EventArgs args) {
        try {
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, "WebView"));
            if (IsDisposed) return;
            await browser.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;
            var core = browser.CoreWebView2;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) {
                if (e.Uri != url) e.Cancel = true;
            };
            core.FrameNavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) {
                e.Cancel = true;
            };
            core.LaunchingExternalUriScheme += delegate(object s, CoreWebView2LaunchingExternalUriSchemeEventArgs e) {
                e.Cancel = true;
            };
            core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) {
                e.Handled = true;
                if (!e.IsUserInitiated || core.Source != url) return;
                if (e.Uri.StartsWith(url + "#backup-", StringComparison.Ordinal)) {
                    var match = System.Text.RegularExpressions.Regex.Match(e.Uri.Substring(url.Length), "^#backup-(pick|reset)-([a-f0-9]{32})$");
                    if (match.Success && !choosingFolder && ChangeBackupLocation != null) {
                        choosingFolder = true;
                        BeginInvoke(new Action(delegate { ChooseFolder(match.Groups[2].Value, match.Groups[1].Value); }));
                    }
                    return;
                }
                string prefix = url + "#choose-directory-";
                if (e.Uri.StartsWith(prefix, StringComparison.Ordinal)) {
                    string request = e.Uri.Substring(prefix.Length);
                    if (!choosingFolder && System.Text.RegularExpressions.Regex.IsMatch(request, "^[0-9a-f]{32}$")) {
                        choosingFolder = true;
                        // Leave the WebView2 callback before entering the modal message loop.
                        BeginInvoke(new Action(delegate { ChooseFolder(request); }));
                    }
                    return;
                }
                // Only the host knows the active database path. Never accept a path from the page.
                if (e.Uri == url + "#open-data-directory") {
                    openData();
                    return;
                }
                if (e.Uri == url + "#auto-update-on" || e.Uri == url + "#auto-update-off") {
                    bool enable = e.Uri == url + "#auto-update-on";
                    BeginInvoke(new Action(delegate {
                        if (!IsDisposed && !maintaining && !updates.SetEnabled(enable))
                            MessageBox.Show(this, "无法保存自动检查偏好，请检查配置目录写入权限。", "设置");
                    }));
                    return;
                }
                if (e.Uri == url + "#create-shortcut" || e.Uri == url + "#check-for-updates") {
                    bool shortcut = e.Uri == url + "#create-shortcut";
                    BeginInvoke(new Action(delegate { Maintenance(shortcut); }));
                    return;
                }
                Uri target;
                if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out target) ||
                    (target.Scheme != "https" && target.Scheme != "http") || target.UserInfo != "") return;
                try { Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true }); }
                catch { MessageBox.Show(this, "无法调用默认浏览器，请检查系统设置。", Text); }
            };
            core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) {
                e.State = CoreWebView2PermissionState.Deny;
            };
            core.NavigationCompleted += delegate(object s, CoreWebView2NavigationCompletedEventArgs e) {
                if (IsDisposed) return;
                if (e.IsSuccess) { status.Hide(); browser.Focus(); PublishUpdates(); }
                else if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    status.Text = "无法加载本地页面，请从托盘退出后重新打开。";
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "Object.defineProperty(window,'__mixiaDesktop',{value:true});" +
                "Object.defineProperty(window,'__mixiaFolderPicker',{value:true});" +
                "Object.defineProperty(window,'__mixiaPreview',{value:" +
                (Application.ProductVersion.Contains("preview") ? "true" : "false") + "});" +
                "Object.defineProperty(window,'__mixiaBuild',{value:'" + Payload.Source + "'});");
            if (!IsDisposed) {
                core.Navigate(url);
                updates.Start();
            }
        } catch {
            if (!IsDisposed) BeginInvoke(fallback);
        }
    }

    private async void ChooseFolder(string request, string backup = null) {
        string result = "!";
        try {
            if (IsDisposed || !Visible || browser.CoreWebView2.Source != url) return;
            string path = backup == "reset" ? "" : FolderPicker.Choose(Handle);
            if (backup != null && path != null) {
                if (IsDisposed || Disposing || browser.CoreWebView2.Source != url) return;
                ChangeBackupLocation("backup " + request + " " + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(path)));
                result = "ok";
            } else
                result = path == null ? "" : Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(path));
        } catch (Exception) {
            // Report an error without disclosing the filesystem path.
        } finally {
            choosingFolder = false;
        }
        try {
            if (IsDisposed || Disposing || browser.CoreWebView2.Source != url) return;
            await browser.CoreWebView2.ExecuteScriptAsync(
                "window.dispatchEvent(new CustomEvent('mixia-folder-" + request +
                "',{detail:'" + result + "'}));");
        } catch (Exception) { /* Closing or locking the vault discards pending selections. */ }
    }

    // Only a boolean and a parsed numeric version enter the update notification.
    private async void PublishUpdates() {
        if (IsDisposed || Disposing) return;
        try {
            var core = browser.CoreWebView2;
            if (core == null || core.Source != url) return;
            await core.ExecuteScriptAsync("window.__mixiaUpdates={enabled:" +
                (updates.Enabled ? "true" : "false") + ",version:'" + updates.Available +
                "'};window.dispatchEvent(new Event('mixia-updates'));");
        } catch (Exception) { /* The page may be reloading after a lock. Navigation republishes state. */ }
    }

    private async void Maintenance(bool shortcut) {
        if (maintaining || IsDisposed || !Visible) return;
        maintaining = true;
        if (!shortcut) updates.Pause();
        try {
            if (shortcut) DesktopUpdate.Shortcut(this);
            else await DesktopUpdate.Check(this, delegate(string message) {
                status.Text = message;
                status.Show();
                status.BringToFront();
            }, closing.Token, updates.Record);
        } catch (Exception error) {
            if (!IsDisposed && !closing.IsCancellationRequested) {
                string message = "无法从 GitHub 获取更新，请检查网络或稍后再试。";
                if (error is InvalidDataException) message = "版本信息或文件校验未通过，已取消更新。";
                else if (error is UnauthorizedAccessException || error is IOException)
                    message = "无法写入程序目录。请检查磁盘空间、写入权限或文件占用。";
                MessageBox.Show(this, message, "检查更新", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        } finally {
            maintaining = false;
            if (!IsDisposed) {
                status.Hide();
                if (!shortcut) updates.Start();
            }
        }
    }

    protected override void Dispose(bool disposing) {
        if (disposing && !IsDisposed) {
            closing.Cancel();
            updates.Dispose();
        }
        base.Dispose(disposing);
    }

    internal void ResetSession() {
        if (browser.CoreWebView2 == null) return;
        status.Show();
        status.BringToFront();
        browser.CoreWebView2.Reload();
    }

    internal void Present() {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized || maximized)
            WindowState = maximized ? FormWindowState.Maximized : FormWindowState.Normal;
        maximized = false;
        Activate();
        browser.Focus();
    }

    // Intercept before WebView2's FormClosing handler tears down the controller.
    protected override void WndProc(ref Message message) {
        if (message.Msg == 0x0010 && !Disposing) { // WM_CLOSE
            SavePosition();
            Hide();
            return;
        }
        base.WndProc(ref message);
    }

    private string PositionFile { get { return Path.Combine(home, "window.txt"); } }
    private void RestorePosition() {
        try {
            if (!File.Exists(PositionFile)) return;
            var p = Array.ConvertAll(File.ReadAllLines(PositionFile), Int32.Parse);
            if (p.Length != 5 || p[2] < 400 || p[3] < 420) return;
            var bounds = new Rectangle(p[0], p[1], p[2], p[3]);
            var area = Screen.FromRectangle(bounds).WorkingArea;
            if (!area.IntersectsWith(new Rectangle(bounds.X, bounds.Y, 150, 25))) return;
            StartPosition = FormStartPosition.Manual;
            Bounds = new Rectangle(Math.Max(area.Left, bounds.Left), Math.Max(area.Top, bounds.Top),
                Math.Min(area.Width, bounds.Width), Math.Min(area.Height, bounds.Height));
            maximized = p[4] == 1;
        } catch { /* Nonessential preference. */ }
    }

    internal void SavePosition() {
        var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
        try {
            File.WriteAllLines(PositionFile, new string[] { b.X.ToString(), b.Y.ToString(),
                b.Width.ToString(), b.Height.ToString(), WindowState == FormWindowState.Maximized ? "1" : "0" });
        } catch { /* Nonessential preference. */ }
    }
}
