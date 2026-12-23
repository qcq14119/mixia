using System;
using System.IO;
using System.Windows.Forms;

// The executable and the vault travel together. Absolute paths from older releases
// are considered only during the first launch, never after a portable folder moves.
internal sealed class Portable {
    internal readonly string Root, Config, Database;
    internal string Marker { get { return Path.Combine(Config, "portable-v1"); } }
    internal bool Existing { get { return File.Exists(Marker); } }

    internal Portable(string root) {
        Root = Path.GetFullPath(root);
        Config = Path.Combine(Root, "config");
        Database = Path.Combine(Root, "data", "accounts.db");
    }

    private static bool Project(string folder) {
        return File.Exists(Path.Combine(folder, "scripts", "windows", "vault.cjs")) &&
            File.Exists(Path.Combine(folder, "web", "package.json")) &&
            File.Exists(Path.Combine(folder, "server", "package.json"));
    }

    // A source checkout already has a root. Keep its release artifact in place so
    // building the same project again doesn't create a second, stale executable.
    internal static string ProgramRoot(string exe) {
        var dir = new DirectoryInfo(Path.GetDirectoryName(exe));
        if (dir.Parent != null && dir.Name.Equals("release", StringComparison.OrdinalIgnoreCase)
            && Project(dir.Parent.FullName)) return dir.Parent.FullName;
        return dir.FullName;
    }

    internal static Portable Locate(string exe, out string launch) {
        launch = null;
        var dir = new DirectoryInfo(ProgramRoot(exe));
        var here = new Portable(dir.FullName);
        if (here.Existing || Project(here.Root) || dir.Name == "密匣") return here;

        var folder = new Portable(Path.Combine(dir.FullName, "密匣"));
        string target = Path.Combine(folder.Root, "密匣.exe");
        if (Directory.Exists(folder.Root) && !folder.Existing) {
            // A cancelled first migration leaves only our launcher. Verify it below on retry.
            string[] files = Directory.GetFileSystemEntries(folder.Root);
            if (files.Length > 0 && !(files.Length == 1 && File.Exists(target)))
                throw new VaultException("旁边已有同名文件夹，未写入任何文件。请检查该目录，或将下载的 EXE 放在其他目录运行。");
        }
        Directory.CreateDirectory(folder.Root);
        if (File.Exists(target)) {
            if (DesktopUpdate.Digest(target) != DesktopUpdate.Digest(exe))
                throw new VaultException("此处已有其他版本，未覆盖。请直接运行目录内的密匣并使用「检查更新」。\n\n" + target);
        } else {
            string tmp = Path.Combine(folder.Root, Guid.NewGuid().ToString("N") + ".tmp");
            try {
                File.Copy(exe, tmp);
                if (DesktopUpdate.Digest(tmp) != DesktopUpdate.Digest(exe)) throw new InvalidDataException();
                File.Move(tmp, target);
            } finally { if (File.Exists(tmp)) File.Delete(tmp); }
        }
        launch = target;
        return folder;
    }

    private static void CopyPreferences(string from, string to) {
        if (!Directory.Exists(from) || (File.GetAttributes(from) & FileAttributes.ReparsePoint) != 0) return;
        Directory.CreateDirectory(to);
        foreach (var file in Directory.GetFiles(from)) {
            if ((File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) continue;
            File.Copy(file, Path.Combine(to, Path.GetFileName(file)));
        }
        foreach (var sub in Directory.GetDirectories(from))
            CopyPreferences(sub, Path.Combine(to, Path.GetFileName(sub)));
    }

    private void ImportPreferences(string old) {
        foreach (var name in new[] { "window.txt", "timeout.txt" }) {
            string source = Path.Combine(old, name), dest = Path.Combine(Config, name);
            if (File.Exists(source) && !File.Exists(dest)) File.Copy(source, dest);
        }
        // Keep cover artwork and appearance preferences, not an entire browser cache.
        string web = Path.Combine(Config, "WebView");
        if (Directory.Exists(web) || !Directory.Exists(Path.Combine(old, "WebView"))) return;
        string tmp = Path.Combine(Config, "prefs-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tmp);
        foreach (var name in new[] { "IndexedDB", "Local Storage" }) {
            string relative = Path.Combine("EBWebView", "Default", name);
            CopyPreferences(Path.Combine(old, "WebView", relative), Path.Combine(tmp, relative));
        }
        Directory.Move(tmp, web);
    }

    internal void Initialize(string legacy, Func<string, string, bool> approve) {
        if (Existing) {
            if (!File.Exists(Database) || new FileInfo(Database).Length == 0)
                throw new VaultException("便携目录中的账号库缺失或为空，未创建新库。请检查目录或恢复备份。\n" + Database);
            return;
        }
        string pointer = Path.Combine(legacy, "vault-path.txt");
        string previous = Path.Combine(legacy, "data", "accounts.db");
        bool registered = File.Exists(pointer);
        if (registered) previous = File.ReadAllText(pointer).Trim();
        bool local = File.Exists(Database);
        if (registered && (!Path.IsPathRooted(previous) || Path.GetFileName(previous) != "accounts.db" ||
            !File.Exists(previous)) && !local)
            throw new VaultException("旧版登记的账号库不可用。请检查原磁盘和路径，未创建新库。");

        bool same = local && String.Equals(Database, previous, StringComparison.OrdinalIgnoreCase);
        if (local && File.Exists(previous) && !same && Project(Root))
            throw new VaultException("存在两份不同的账号库，未自动切换。请先按 README 选择要使用的账号库。");
        bool copy = !local && File.Exists(previous);
        if (copy && !approve(previous, Database))
            throw new VaultException("已取消迁移，原账号库未更改。");
        if (local && new FileInfo(Database).Length == 0)
            throw new VaultException("当前目录中的账号库为空。请先检查备份和数据文件。");
        Directory.CreateDirectory(Config);
        Directory.CreateDirectory(Path.GetDirectoryName(Database));
        Directory.CreateDirectory(Path.Combine(Root, "backup"));
        if (copy || same) ImportPreferences(legacy);
        if (copy) {
            // Copy only a closed, checkpointed database. No overwrites, even on retry.
            string tmp = Database + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try {
                using (var input = File.Open(previous, FileMode.Open, FileAccess.Read, FileShare.None)) {
                    if (input.Length == 0 || File.Exists(previous + "-journal") ||
                        (File.Exists(previous + "-wal") && new FileInfo(previous + "-wal").Length != 0))
                        throw new VaultException("请先正常打开并退出旧版，确认未写入的更改已保存，再进行迁移。");
                    using (var output = File.Open(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                        input.CopyTo(output);
                        output.Flush(true);
                    }
                    File.Move(tmp, Database);
                }
            } finally { if (File.Exists(tmp)) File.Delete(tmp); }
        }
    }

    internal static bool Confirm(string from, string to) {
        return MessageBox.Show("检测到旧版账号库。是否复制到新的便携目录？\n\n原位置\n" + from +
            "\n\n新位置\n" + to + "\n\n原文件保留，不会自动同步。请先退出旧版和网页版。",
            "迁移密匣", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK;
    }
}
