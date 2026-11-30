// Lightweight Windows host. Uses the installed .NET Framework and WebView2 runtime.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.8", FrameworkDisplayName = ".NET Framework 4.8")]

namespace TypeWords.Desktop {
  internal static class Program {
    internal static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    internal static string Root;
    internal static string Profile;
    internal static string LegacyProfile;
    internal static bool SkipMigration;
    internal static int DebugPort;
    internal static string Option(string[] args, string name, string fallback) {
      int index = Array.IndexOf(args, name);
      return index >= 0 && index + 1 < args.Length ? args[index + 1] : fallback;
    }
    [STAThread] private static int Main(string[] args) {
      try {
        Root = Path.GetFullPath(Option(args, "--root", Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "..")));
        Profile = Path.GetFullPath(Option(args, "--profile", Path.Combine(Root, ".local", "desktop-profile")));
        LegacyProfile = Path.GetFullPath(Option(args, "--legacy-profile", Path.Combine(Root, ".local", "browser-profile")));
        if (!Profile.StartsWith(Path.Combine(Root, ".local") + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("The desktop profile must stay inside this project's .local directory.");
        if (!LegacyProfile.StartsWith(Path.Combine(Root, ".local") + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new Exception("The legacy profile must stay inside this project's .local directory.");
        if (!File.Exists(Path.Combine(Root, "package.json"))) throw new Exception("TypeWords project directory not found.");
        SkipMigration = Array.IndexOf(args, "--no-migrate") >= 0;
        int.TryParse(Option(args, "--debug-port", "0"), out DebugPort);
        if (Array.IndexOf(args, "--ensure-server") >= 0) { AppServer.EnsureAsync().GetAwaiter().GetResult(); return 0; }
        string key;
        using (var hash = SHA256.Create()) key = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(Profile.ToLowerInvariant()))).Replace("-", "").Substring(0, 16);
        bool created;
        using (var single = new Mutex(true, "Local\\TypeWords.Desktop." + key, out created)) {
          if (!created) { ActivateExisting(); return 0; }
          try { Native.SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { Native.SetProcessDPIAware(); }
          Application.EnableVisualStyles();
          Application.SetCompatibleTextRenderingDefault(false);
          Directory.CreateDirectory(Profile);
          File.WriteAllText(Path.Combine(Profile, "desktop.pid"), Process.GetCurrentProcess().Id.ToString());
          Application.Run(new MainWindow());
        }
        return 0;
      } catch (Exception error) {
        if (Array.IndexOf(args, "--ensure-server") >= 0) {
          string logs = Path.Combine(Root, ".local", "logs");
          Directory.CreateDirectory(logs);
          File.WriteAllText(Path.Combine(logs, "desktop-error.log"), error.ToString());
          return 1;
        }
        MessageBox.Show(error.Message, "TypeWords", MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
      }
    }
    private static void ActivateExisting() {
      string file = Path.Combine(Profile, "desktop.pid");
      for (int attempt = 0; attempt < 30; attempt++) {
        try {
          var process = Process.GetProcessById(int.Parse(File.ReadAllText(file)));
          if (!String.Equals(process.MainModule.FileName, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase)) return;
          IntPtr handle = process.MainWindowHandle;
          if (handle != IntPtr.Zero) {
            if (Native.IsIconic(handle)) Native.ShowWindow(handle, 9);
            Native.SetForegroundWindow(handle);
            return;
          }
        } catch {}
        Thread.Sleep(30);
      }
    }
  }

  internal static class AppServer {
    private static readonly HttpClient Client = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromMilliseconds(400) };
    private static async Task<int> ProbeAsync() {
      try {
        string json = await Client.GetStringAsync("http://127.0.0.1:5567/api/local-health").ConfigureAwait(false);
        var value = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
        return value.ContainsKey("app") && Convert.ToString(value["app"]) == "TypeWords" ? Convert.ToInt32(value["pid"]) : 0;
      } catch { return 0; }
    }
    internal static Task<int> EnsureAsync() {
      // A named Mutex belongs to its acquiring thread: keep the entire lock synchronous.
      return Task.Run(() => {
        using (var gate = new Mutex(false, "Local\\TypeWords-5567")) {
          bool locked = false;
          try {
            try { locked = gate.WaitOne(30000); } catch (AbandonedMutexException) { locked = true; }
            if (!locked) throw new Exception("Another TypeWords launch is still running.");
            // Query the local TCP table instead of waiting for a refused connection.
            foreach (var endpoint in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()) {
              if (endpoint.Port != 5567 || !(IPAddress.IsLoopback(endpoint.Address) || endpoint.Address.Equals(IPAddress.Any) || endpoint.Address.Equals(IPAddress.IPv6Any))) continue;
              int existing = ProbeAsync().GetAwaiter().GetResult();
              if (existing > 0) return existing;
              throw new InvalidOperationException("Port 5567 is occupied. Stop the previous TypeWords server or the application using that port.");
            }
            string entry = Path.Combine(Program.Root, ".output", "server", "index.mjs");
            string node = Path.Combine(File.ReadAllText(Path.Combine(Program.Root, ".local", "runtime-path.txt")).Trim(), "node.exe");
            if (!File.Exists(entry) || !File.Exists(node)) throw new Exception("The local runtime or production build is missing. Run Rebuild-TypeWords.ps1 first.");
            string logs = Path.Combine(Program.Root, ".local", "logs");
            Directory.CreateDirectory(logs);
            var info = new ProcessStartInfo {
              FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "cmd.exe"),
              Arguments = "/d /s /c \"\"" + node + "\" \"" + entry + "\" 1>>\"" + Path.Combine(logs, "server.log") + "\" 2>>\"" + Path.Combine(logs, "server-error.log") + "\"\"",
              WorkingDirectory = Program.Root, UseShellExecute = false, CreateNoWindow = true
            };
            info.EnvironmentVariables["NODE_ENV"] = "production";
            info.EnvironmentVariables["HOST"] = info.EnvironmentVariables["NITRO_HOST"] = "127.0.0.1";
            info.EnvironmentVariables["PORT"] = info.EnvironmentVariables["NITRO_PORT"] = "5567";
            using (var process = Process.Start(info)) {
              var deadline = DateTime.UtcNow.AddSeconds(30);
              while (DateTime.UtcNow < deadline) {
                int pid = ProbeAsync().GetAwaiter().GetResult();
                if (pid > 0) {
                  File.WriteAllText(Path.Combine(Program.Root, ".local", "server.pid"), pid.ToString());
                  return pid;
                }
                if (process.HasExited) throw new Exception("TypeWords exited during startup. See .local\\logs\\server-error.log.");
                Thread.Sleep(60);
              }
              throw new Exception("TypeWords did not become ready within 30 seconds. See .local\\logs.");
            }
          } finally { if (locked) gate.ReleaseMutex(); }
        }
      });
    }
  }

  public sealed class WindowStateData {
    public bool Dark = true;
    public int Width = 1280;
    public int Height = 900;
    public bool Maximized;
  }

  internal sealed class CaptionButton : Button {
    protected override bool ShowFocusCues { get { return false; } }
    protected override void OnPaint(PaintEventArgs e) {
      Color background = ClientRectangle.Contains(PointToClient(Cursor.Position)) && Enabled ? FlatAppearance.MouseOverBackColor : BackColor;
      e.Graphics.Clear(background);
      TextRenderer.DrawText(e.Graphics, Text, Font, ClientRectangle, ForeColor,
        TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
    }
  }

  internal sealed class MainWindow : Form {
    private readonly Stopwatch clock = Stopwatch.StartNew();
    private readonly WebView2 browser = new WebView2();
    private readonly Panel titlebar = new Panel { Dock = DockStyle.Top, Height = 40 };
    private readonly Panel content = new Panel { Dock = DockStyle.Fill };
    private readonly Label title = new Label { Text = "TypeWords", AutoSize = true, Location = new Point(46, 12), Font = new Font("Segoe UI", 10, FontStyle.Bold) };
    private readonly Label loading = new Label { Text = "正在打开 TypeWords…", Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 12) };
    private readonly List<Button> buttons = new List<Button>();
    private readonly WindowStateData state;
    private readonly string stateFile = Path.Combine(Program.Profile, "window.json");
    private Button maximize;
    private readonly float dpiScale = Native.GetDpiForSystem() / 96f;
    private Rectangle normalBounds;
    private long shownMs, serverMs, webviewMs;
    private bool ready;
    private bool closingRequested, closePermitted;
    private TaskCompletionSource<bool> flushFinished;

    internal MainWindow() {
      state = LoadState();
      Text = "TypeWords";
      Icon = new Icon(Path.Combine(Program.Root, "public", "typewords-desktop.ico"));
      FormBorderStyle = FormBorderStyle.None;
      AutoScaleMode = AutoScaleMode.None;
      MinimumSize = new Size(850, 560);
      Padding = new Padding(6);
      StartPosition = FormStartPosition.CenterScreen;
      Rectangle area = Screen.PrimaryScreen.WorkingArea;
      MaximizedBounds = area;
      browser.Dock = DockStyle.Fill;
      content.Controls.Add(browser);
      content.Controls.Add(loading);
      loading.BringToFront();
      Controls.Add(content);
      Controls.Add(titlebar);
      var logo = new PictureBox { Image = Icon.ToBitmap(), SizeMode = PictureBoxSizeMode.Zoom, Size = new Size(24, 24), Location = new Point(12, 8) };
      titlebar.Controls.Add(logo);
      titlebar.Controls.Add(title);
      var controls = new FlowLayoutPanel { Dock = DockStyle.Right, Width = 138, FlowDirection = FlowDirection.LeftToRight, WrapContents = false, Margin = Padding.Empty, Padding = Padding.Empty };
      controls.Controls.Add(MakeButton("\uE921", "最小化", (s,e) => WindowState = FormWindowState.Minimized));
      maximize = MakeButton("\uE922", "最大化或还原", (s,e) => ToggleMaximize());
      controls.Controls.Add(maximize);
      controls.Controls.Add(MakeButton("\uE8BB", "关闭", (s,e) => Close()));
      titlebar.Controls.Add(controls);
      foreach (Control control in new Control[] { titlebar, title, logo }) {
        control.MouseDown += (s,e) => {
          if (e.Button == MouseButtons.Left && e.Clicks == 1) { Native.ReleaseCapture(); Native.SendMessage(Handle, 0xA1, new IntPtr(2), IntPtr.Zero); }
        };
        control.DoubleClick += (s,e) => ToggleMaximize();
      }
      Resize += (s,e) => { if (maximize != null) maximize.Text = WindowState == FormWindowState.Maximized ? "\uE923" : "\uE922"; };
      // Code-created controls use logical pixels; font points already follow Windows DPI.
      Scale(new SizeF(dpiScale, dpiScale));
      Size = new Size(Math.Min((int)(state.Width * dpiScale), area.Width - 40), Math.Min((int)(state.Height * dpiScale), area.Height - 40));
      normalBounds = Bounds;
      ApplyTheme(state.Dark);
      Shown += async (s,e) => {
        shownMs = clock.ElapsedMilliseconds;
        if (state.Maximized) WindowState = FormWindowState.Maximized;
        await InitializeAsync();
      };
    }
    private WindowStateData LoadState() {
      try { return Program.Json.Deserialize<WindowStateData>(File.ReadAllText(stateFile)); } catch { return new WindowStateData(); }
    }
    private Button MakeButton(string glyph, string accessibleName, EventHandler click) {
      var button = new CaptionButton { Text = glyph, AccessibleName = accessibleName, Font = new Font("Segoe MDL2 Assets", 10), FlatStyle = FlatStyle.Flat, Size = new Size(46, 40), Margin = Padding.Empty, TabStop = false };
      button.FlatAppearance.BorderSize = 0;
      button.Click += click;
      buttons.Add(button);
      return button;
    }
    private void ToggleMaximize() {
      MaximizedBounds = Screen.FromControl(this).WorkingArea;
      if (WindowState == FormWindowState.Maximized) {
        WindowState = FormWindowState.Normal;
        Bounds = normalBounds;
      } else {
        normalBounds = Bounds;
        WindowState = FormWindowState.Maximized;
      }
    }
    private void ApplyTheme(bool dark) {
      state.Dark = dark;
      Color background = ColorTranslator.FromHtml(dark ? "#202124" : "#e6e8eb");
      Color foreground = ColorTranslator.FromHtml(dark ? "#e5e7eb" : "#363a40");
      BackColor = titlebar.BackColor = content.BackColor = loading.BackColor = background;
      ForeColor = title.ForeColor = loading.ForeColor = foreground;
      browser.DefaultBackgroundColor = background;
      foreach (var button in buttons) {
        button.BackColor = background;
        button.ForeColor = foreground;
        button.FlatAppearance.MouseOverBackColor = button.AccessibleName == "关闭" ? Color.FromArgb(224, 57, 61) : ColorTranslator.FromHtml(dark ? "#35373a" : "#e3e5e8");
      }
      if (IsHandleCreated) {
        int corners = 2, useDark = dark ? 1 : 0, noBorder = unchecked((int)0xfffffffe);
        Native.DwmSetWindowAttribute(Handle, 33, ref corners, 4);
        Native.DwmSetWindowAttribute(Handle, 20, ref useDark, 4);
        Native.DwmSetWindowAttribute(Handle, 34, ref noBorder, 4);
      }
    }
    private void MigrateLegacyStorage() {
      string marker = Path.Combine(Program.Profile, "legacy-imported.txt");
      if (Program.SkipMigration || File.Exists(marker)) return;
      string source = Path.Combine(Program.LegacyProfile, "Default");
      string destination = Path.Combine(Program.Profile, "EBWebView", "Default");
      string staging = Path.Combine(Program.Profile, "storage-import");
      // Finish copying both stores before exposing either to WebView2. A locked old
      // profile fails here without creating a partial live database. Staging is reusable.
      if (!Directory.Exists(Path.Combine(destination, "IndexedDB")) || Directory.Exists(staging)) {
        foreach (string name in new[] { "IndexedDB", "Local Storage" }) {
          string directory = Path.Combine(source, name);
          if (Directory.Exists(directory)) CopyDirectory(directory, Path.Combine(staging, name));
        }
        Directory.CreateDirectory(destination);
        foreach (string name in new[] { "IndexedDB", "Local Storage" }) {
          string directory = Path.Combine(staging, name);
          string target = Path.Combine(destination, name);
          if (Directory.Exists(directory) && !Directory.Exists(target)) Directory.Move(directory, target);
        }
      }
      File.WriteAllText(marker, "Imported existing local site storage on " + DateTime.UtcNow.ToString("O"));
    }
    private static void CopyDirectory(string source, string destination) {
      Directory.CreateDirectory(destination);
      foreach (string file in Directory.GetFiles(source)) File.Copy(file, Path.Combine(destination, Path.GetFileName(file)), true);
      foreach (string directory in Directory.GetDirectories(source)) CopyDirectory(directory, Path.Combine(destination, Path.GetFileName(directory)));
    }
    private async Task InitializeAsync() {
      try {
        MigrateLegacyStorage();
        Task<int> server = AppServer.EnsureAsync();
        var options = new CoreWebView2EnvironmentOptions();
        if (Program.DebugPort > 0) options.AdditionalBrowserArguments = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + Program.DebugPort;
        var environment = await CoreWebView2Environment.CreateAsync(null, Program.Profile, options);
        await browser.EnsureCoreWebView2Async(environment);
        webviewMs = clock.ElapsedMilliseconds;
        var core = browser.CoreWebView2;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.AreDevToolsEnabled = Program.DebugPort > 0;
        core.WebMessageReceived += OnWebMessage;
        core.NewWindowRequested += (s,e) => { e.Handled = true; OpenExternal(e.Uri); };
        core.NavigationStarting += (s,e) => {
          Uri uri;
          if (Uri.TryCreate(e.Uri, UriKind.Absolute, out uri) && (uri.Scheme == "http" || uri.Scheme == "https") && !(uri.Host == "localhost" && uri.Port == 5567)) { e.Cancel = true; OpenExternal(e.Uri); }
        };
        core.WindowCloseRequested += (s,e) => Close();
        core.NavigationCompleted += (s,e) => {
          if (!e.IsSuccess) loading.Text = "页面暂时无法打开，请关闭窗口后重试。";
          else { loading.Visible = false; browser.Focus(); }
        };
        await server;
        serverMs = clock.ElapsedMilliseconds;
        core.Navigate("http://localhost:5567/words");
      } catch (Exception error) {
        loading.Text = "启动未完成\n\n" + error.Message + "\n\n请关闭旧版 TypeWords 窗口后重试。";
        string directory = Path.Combine(Program.Root, ".local", "logs");
        Directory.CreateDirectory(directory);
        File.WriteAllText(Path.Combine(directory, "desktop-error.log"), error.ToString());
      }
    }
    private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args) {
      try {
        if (!args.Source.StartsWith("http://localhost:5567/", StringComparison.OrdinalIgnoreCase)) return;
        var message = Program.Json.Deserialize<Dictionary<string, object>>(args.WebMessageAsJson);
        string type = Convert.ToString(message["type"]);
        if (type == "theme") ApplyTheme(Convert.ToBoolean(message["dark"]));
        if (type == "flush-complete" && flushFinished != null) flushFinished.TrySetResult(true);
        if (type == "ready" && !ready) {
          ready = true;
          loading.Visible = false;
          string directory = Path.Combine(Program.Root, ".local", "logs");
          Directory.CreateDirectory(directory);
          File.WriteAllText(Path.Combine(directory, "desktop-startup.json"), Program.Json.Serialize(new { windowVisibleMs = shownMs, serviceAndWebViewReadyMs = serverMs, webViewReadyMs = webviewMs, appMountedMs = clock.ElapsedMilliseconds }));
        }
      } catch {}
    }
    private static void OpenExternal(string address) {
      Uri uri;
      if (Uri.TryCreate(address, UriKind.Absolute, out uri) && (uri.Scheme == "https" || uri.Scheme == "http")) Process.Start(new ProcessStartInfo(address) { UseShellExecute = true });
    }
    protected override void OnHandleCreated(EventArgs e) {
      base.OnHandleCreated(e);
      if (state != null) ApplyTheme(state.Dark);
    }
    protected override async void OnFormClosing(FormClosingEventArgs e) {
      if (closePermitted || e.CloseReason == CloseReason.WindowsShutDown) { base.OnFormClosing(e); return; }
      e.Cancel = true;
      base.OnFormClosing(e);
      if (closingRequested) return;
      closingRequested = true;
      try {
        if (browser.CoreWebView2 != null) {
          flushFinished = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
          var script = browser.CoreWebView2.ExecuteScriptAsync("(()=>{const tasks=[];window.dispatchEvent(new CustomEvent('typewords:flush',{detail:{waitUntil:p=>tasks.push(p)}}));Promise.allSettled(tasks).then(()=>chrome.webview.postMessage({type:'flush-complete'}));})()");
          var flushed = Task.WhenAll(script, flushFinished.Task);
          var timeout = Task.Delay(1500);
          if (await Task.WhenAny(flushed, timeout) == flushed) await flushed;
        }
      } catch {}
      closePermitted = true;
      Close();
    }
    protected override void OnFormClosed(FormClosedEventArgs e) {
      Rectangle bounds = WindowState == FormWindowState.Normal ? Bounds : WindowState == FormWindowState.Maximized ? normalBounds : RestoreBounds;
      state.Width = (int)(bounds.Width / dpiScale);
      state.Height = (int)(bounds.Height / dpiScale);
      state.Maximized = WindowState == FormWindowState.Maximized;
      try { File.WriteAllText(stateFile, Program.Json.Serialize(state)); } catch {}
      browser.Dispose();
      base.OnFormClosed(e);
    }
    protected override CreateParams CreateParams {
      get { var value = base.CreateParams; value.Style |= 0x00040000 | 0x00020000 | 0x00010000 | 0x00080000; return value; }
    }
    protected override void WndProc(ref Message message) {
      // Preserve activation semantics, but let our themed client titlebar own painting.
      if (message.Msg == 0x86 && WindowState != FormWindowState.Minimized) {
        message.LParam = new IntPtr(-1);
        base.WndProc(ref message);
        Invalidate(false);
        titlebar.Invalidate(true);
        return;
      }
      if (message.Msg == 0x85) { message.Result = IntPtr.Zero; return; }
      if (message.Msg == 0x112) {
        int command = message.WParam.ToInt32() & 0xfff0;
        if (command == 0xf030 || command == 0xf120 && WindowState == FormWindowState.Maximized) {
          ToggleMaximize(); message.Result = IntPtr.Zero; return;
        }
      }
      if (message.Msg == 0x83 && message.WParam != IntPtr.Zero) { message.Result = IntPtr.Zero; return; }
      if (message.Msg == 0x84 && WindowState == FormWindowState.Normal) {
        long point = message.LParam.ToInt64();
        Point client = PointToClient(new Point((short)(point & 0xffff), (short)((point >> 16) & 0xffff)));
        int border = Math.Max(6, (int)(6 * dpiScale));
        bool left = client.X < border, right = client.X >= ClientSize.Width - border, top = client.Y < border, bottom = client.Y >= ClientSize.Height - border;
        int hit = top && left ? 13 : top && right ? 14 : bottom && left ? 16 : bottom && right ? 17 : left ? 10 : right ? 11 : top ? 12 : bottom ? 15 : 0;
        if (hit > 0) { message.Result = new IntPtr(hit); return; }
      }
      base.WndProc(ref message);
    }
  }

  internal static class Native {
    [DllImport("user32.dll")] internal static extern bool SetForegroundWindow(IntPtr handle);
    [DllImport("user32.dll")] internal static extern bool ShowWindow(IntPtr handle, int command);
    [DllImport("user32.dll")] internal static extern bool IsIconic(IntPtr handle);
    [DllImport("user32.dll")] internal static extern bool ReleaseCapture();
    [DllImport("user32.dll")] internal static extern IntPtr SendMessage(IntPtr handle, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] internal static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] internal static extern uint GetDpiForSystem();
    [DllImport("user32.dll")] internal static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("dwmapi.dll")] internal static extern int DwmSetWindowAttribute(IntPtr handle, int attribute, ref int value, int size);
  }
}
