using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

// Owned by the desktop window. The automatic path only reads the release redirect.
internal sealed class UpdateMonitor : IDisposable {
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    private readonly string path;
    private readonly Action notify;
    private CancellationTokenSource pending;
    private DateTime next;
    private bool disposed;
    internal bool Enabled { get; private set; }
    internal Version Available { get; private set; }

    internal UpdateMonitor(string config, Action changed) {
        path = Path.Combine(config, "update-check.txt");
        notify = changed;
        Enabled = true;
        timer.Tick += delegate { Probe(); };
        try {
            if (!File.Exists(path)) return;
            string[] lines = File.ReadAllLines(path);
            if (lines.Length == 0) return;
            Enabled = lines[0] != "off";
            if (!Enabled) return;
            long ticks;
            if (Int64.TryParse(lines[0], out ticks) && ticks > 0 && ticks <= DateTime.UtcNow.AddDays(1).Ticks)
                next = new DateTime(ticks, DateTimeKind.Utc);
            Version cached;
            if (lines.Length > 1 && Version.TryParse(lines[1], out cached) &&
                cached.Build >= 0 && cached.Revision == -1 && cached > DesktopUpdate.Current)
                Available = cached;
        } catch (IOException) { Enabled = false; }
        catch (UnauthorizedAccessException) { Enabled = false; }
    }

    private void Schedule(int minimumSeconds) {
        timer.Stop();
        if (!Enabled || disposed) return;
        // Periodically re-evaluate UTC after suspend or a wall clock adjustment.
        double remaining = (next - DateTime.UtcNow).TotalSeconds;
        timer.Interval = (int)(1000 * Math.Max(minimumSeconds, Math.Min(900, remaining)));
        timer.Start();
    }

    internal void Start() { Schedule(15); }

    private void Save(bool enabled, DateTime when, Version available) {
        string temp = path + ".tmp";
        File.WriteAllLines(temp, new[] { enabled ? when.Ticks.ToString() : "off",
            available == null ? "" : available.ToString() });
        if (File.Exists(path)) File.Replace(temp, path, null);
        else File.Move(temp, path);
    }

    internal bool SetEnabled(bool value) {
        if (disposed || value == Enabled) return true;
        try { Save(value, DateTime.MinValue, null); }
        catch (IOException) { return false; }
        catch (UnauthorizedAccessException) { return false; }
        Enabled = value;
        Pause();
        Available = null;
        next = DateTime.MinValue;
        Schedule(1);
        notify();
        return true;
    }

    internal void Pause() {
        timer.Stop();
        var active = pending;
        pending = null;
        if (active != null) active.Cancel();
    }

    internal void Record(Version latest) {
        if (!Enabled || disposed) return;
        // Preserve the last known update during an outage.
        if (latest != null) Available = latest > DesktopUpdate.Current ? latest : null;
        next = DateTime.UtcNow.AddHours(latest == null ? 6 : 24);
        try { Save(Enabled, next, Available); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        Schedule(1);
        notify();
    }

    private async void Probe() {
        if (disposed || !Enabled) return;
        if (next > DateTime.UtcNow) { Schedule(1); return; }
        timer.Stop();
        using (var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10))) {
            pending = timeout;
            Version result = null;
            try {
                result = await Task.Run(async delegate {
                    using (var client = DesktopUpdate.Client())
                        return await DesktopUpdate.Latest(client, timeout.Token);
                });
            } catch (Exception) {
                // Automatic checks never interrupt the user, including on timeout or invalid redirects.
            }
            if (pending != timeout) return;
            pending = null;
            Record(result);
        }
    }

    public void Dispose() {
        disposed = true;
        Pause();
        timer.Dispose();
    }
}
