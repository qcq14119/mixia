using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Net;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

// No caller-supplied URL, file name or executable arguments cross the WebView boundary.
internal static class DesktopUpdate {
    internal const string FileName = "Mixia-Windows-x64.exe";
    private const string Releases = "https://github.com/qcq14119/mixia/releases/";
    private const long MaxBytes = 256L * 1024 * 1024;
    private static readonly string Running = Application.ExecutablePath;
    internal static string RestartPath;

    private static Version installed;
    internal static Version Current {
        get { return installed ?? Assembly.GetExecutingAssembly().GetName().Version; }
    }

    internal static HttpClient Client() {
        // The framework compiler may otherwise select legacy TLS defaults.
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        client.DefaultRequestHeaders.UserAgent.ParseAdd("Mixia-Desktop/" + Current.ToString(3));
        client.Timeout = TimeSpan.FromSeconds(30);
        return client;
    }

    internal static Version ParseLatest(Uri location) {
        string prefix = Releases + "tag/v";
        Version version;
        if (location == null || !location.IsAbsoluteUri ||
            !location.AbsoluteUri.StartsWith(prefix, StringComparison.Ordinal)) throw new InvalidDataException();
        string tag = location.AbsoluteUri.Substring(prefix.Length);
        if (!Regex.IsMatch(tag, @"\A[0-9]+\.[0-9]+\.[0-9]+\z") || !Version.TryParse(tag, out version))
            throw new InvalidDataException();
        return version;
    }

    // Read GitHub's public latest-release redirect without requiring a GitHub account or API quota.
    internal static async Task<Version> Latest(HttpClient client, CancellationToken cancel) {
        using (var request = new HttpRequestMessage(HttpMethod.Get, Releases + "latest")) {
            request.Headers.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
            using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel)) {
                if ((int)response.StatusCode != 302 && (int)response.StatusCode != 301)
                    throw new HttpRequestException();
                return ParseLatest(response.Headers.Location);
            }
        }
    }

    internal static string ParseChecksum(string line) {
        line = line.TrimEnd('\r', '\n');
        if (line.Length != 64 + 2 + FileName.Length ||
            line.Substring(64) != "  " + FileName ||
            !Regex.IsMatch(line.Substring(0, 64), @"\A[a-fA-F0-9]{64}\z")) throw new InvalidDataException();
        return line.Substring(0, 64);
    }

    internal static string Digest(string path) {
        using (var file = File.OpenRead(path))
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
    }
    internal static void Verify(string path, string digest, Version version) {
        if (!String.Equals(Digest(path), digest, StringComparison.OrdinalIgnoreCase) ||
            FileVersionInfo.GetVersionInfo(path).ProductVersion != version.ToString())
            throw new InvalidDataException();
    }
    private static string TemporaryFile(string target) {
        return Path.Combine(Path.GetDirectoryName(target), ".mixia-" + Guid.NewGuid().ToString("N") + ".tmp");
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern void SHChangeNotify(int eventId, uint flags, string path, IntPtr unused);

    private static void RefreshItem(string path, bool existed) {
        const int SHCNE_CREATE = 2, SHCNE_UPDATEITEM = 0x2000;
        const uint SHCNF_PATHW = 5, SHCNF_FLUSHNOWAIT = 0x2000;
        SHChangeNotify(existed ? SHCNE_UPDATEITEM : SHCNE_CREATE,
            SHCNF_PATHW | SHCNF_FLUSHNOWAIT, path, IntPtr.Zero);
    }

    private static string WriteShortcutIcon(string target) {
        string config = new Portable(Portable.ProgramRoot(target)).Config;
        Directory.CreateDirectory(config);
        string icon = Path.Combine(config, "Mixia.ico");
        string tmp = TemporaryFile(icon);
        bool existed = File.Exists(icon);
        try {
            using (var source = Assembly.GetExecutingAssembly().GetManifestResourceStream("Mixia.ico")) {
                if (source == null || source.Length == 0) throw new InvalidDataException();
                using (var output = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write))
                    source.CopyTo(output);
            }
            if (existed) File.Replace(tmp, icon, null);
            else File.Move(tmp, icon);
        } finally { if (File.Exists(tmp)) File.Delete(tmp); }
        RefreshItem(icon, existed);
        return icon;
    }

    internal static string CreateShortcut(string target, string desktop) {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        string[] names = { "密匣.lnk", "密匣（便携版）.lnk" };
        // Repair the existing link first, even if the primary name is now free.
        foreach (string name in names) {
            string path = Path.Combine(desktop, name);
            if (!File.Exists(path)) continue;
            dynamic link = shell.CreateShortcut(path);
            if (!String.Equals((string)link.TargetPath, target, StringComparison.OrdinalIgnoreCase)) continue;
            link.IconLocation = WriteShortcutIcon(target) + ",0";
            link.Save();
            RefreshItem(path, true);
            return "已更新桌面快捷方式「" + Path.GetFileNameWithoutExtension(name) + "」的图标。";
        }
        foreach (string name in names) {
            string path = Path.Combine(desktop, name);
            dynamic link = shell.CreateShortcut(path);
            bool existed = File.Exists(path);
            if (existed) {
                if (File.Exists((string)link.TargetPath)) continue;
                if (MessageBox.Show("是否修复已失效的快捷方式？\n" + path, "密匣",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) continue;
                link.Arguments = "";
            }
            link.TargetPath = target;
            link.WorkingDirectory = Path.GetDirectoryName(target);
            link.IconLocation = WriteShortcutIcon(target) + ",0";
            link.Save();
            RefreshItem(path, existed);
            return "已" + (existed ? "修复" : "创建") + "桌面快捷方式「" + Path.GetFileNameWithoutExtension(name) + "」。";
        }
        return "桌面已有其他同名快捷方式，未覆盖。";
    }

    internal static void Shortcut(Form owner) {
        string message;
        try {
            message = CreateShortcut(Running, Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));
        } catch {
            message = "无法创建或修复快捷方式，请检查桌面和密匣配置目录的写入权限。";
        }
        MessageBox.Show(owner, message, "密匣");
    }

    private static void OfferRestart(Form owner, string path, string message) {
        if (MessageBox.Show(owner, message + "\n\n现在重启并重新解锁吗？", "密匣",
            MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes) {
            RestartPath = path;
        }
    }

    // Follow only GitHub's HTTPS release asset redirects, with a bounded download.
    private static async Task Fetch(HttpClient client, string urlString, Stream file, long limit, CancellationToken cancel) {
        var url = new Uri(urlString);
        for (int hops = 0; hops < 5; hops++) {
            if (url.Scheme != "https" || !url.IsDefaultPort || url.UserInfo != "" ||
                !(url.Host == "github.com" || url.Host.EndsWith(".githubusercontent.com", StringComparison.OrdinalIgnoreCase)))
                throw new InvalidDataException();
            using (var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, cancel)) {
                if ((int)response.StatusCode >= 300 && (int)response.StatusCode < 400 &&
                    response.Headers.Location != null) {
                    url = new Uri(url, response.Headers.Location);
                    continue;
                }
                response.EnsureSuccessStatusCode();
                var length = response.Content.Headers.ContentLength;
                if (length > limit) throw new InvalidDataException();
                using (var input = await response.Content.ReadAsStreamAsync())
                using (cancel.Register(() => input.Dispose())) {
                    var buffer = new byte[81920];
                    int read;
                    while ((read = await input.ReadAsync(buffer, 0, buffer.Length, cancel)) > 0) {
                        if (file.Length + read > limit) throw new InvalidDataException();
                        await file.WriteAsync(buffer, 0, read, cancel);
                    }
                }
                if (file.Length == 0 || (length.HasValue && file.Length != length.Value)) throw new InvalidDataException();
                return;
            }
        }
        throw new InvalidDataException();
    }

    internal static async Task<string> Download(HttpClient client, Version version, string path, CancellationToken cancel) {
        string url = Releases + "download/v" + version + "/" + FileName;
        string digest;
        using (var check = new MemoryStream()) {
            await Fetch(client, url + ".sha256", check, 1024, cancel);
            digest = ParseChecksum(System.Text.Encoding.ASCII.GetString(check.ToArray()));
        }
        using (var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, true))
            await Fetch(client, url, file, MaxBytes, cancel);
        return digest;
    }

    internal static void Replace(string tmp, string target, string digest, Version version) {
        Verify(tmp, digest, version);
        var folder = Portable.ProgramRoot(target);
        string backups = Path.Combine(folder, "backup");
        Directory.CreateDirectory(backups);
        string backup = Path.Combine(backups, "密匣-" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".exe.bak");
        File.Replace(tmp, target, backup);
    }

    internal static async Task Check(Form owner, Action<string> status, CancellationToken cancel, Action<Version> observed) {
        using (var client = Client()) {
            status("正在检查 GitHub 上的最新正式版…");
            var version = await Latest(client, cancel);
            cancel.ThrowIfCancellationRequested();
            observed(version);
            if (version <= Current) {
                MessageBox.Show(owner, "当前版本 v" + Current.ToString(3) + " 已是最新版本。", "检查更新");
                return;
            }
            if (MessageBox.Show(owner, "发现新版本 v" + version + "。\n\n将替换当前程序并保留上一版程序。账号库位置不变。建议先备份数据。\n\n现在下载并更新吗？",
                "密匣 v" + Current.ToString(3), MessageBoxButtons.YesNo, MessageBoxIcon.Information) != DialogResult.Yes) return;
            status("正在下载密匣 v" + version + "…");
            string tmp = TemporaryFile(Running);
            string digest;
            try {
                using (var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel)) {
                    limit.CancelAfter(TimeSpan.FromMinutes(10));
                    digest = await Download(client, version, tmp, limit.Token);
                }
                cancel.ThrowIfCancellationRequested();
                status("正在校验文件并更新…");
                var existing = FileVersionInfo.GetVersionInfo(Running);
                if (new Version(existing.FileMajorPart, existing.FileMinorPart, existing.FileBuildPart) >= version)
                    throw new InvalidDataException();
                Replace(tmp, Running, digest, version);
                installed = version;
                observed(version);
            } finally { if (File.Exists(tmp)) File.Delete(tmp); }
            OfferRestart(owner, Running, "已更新到 v" + version + "，下次启动生效。");
        }
    }
}
