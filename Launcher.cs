using System;
using System.IO;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class DecayIndex : Form {
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    string Home = "http://127.0.0.1:48731/";
    const string Community = "https://decayindex.co.uk/";
    readonly WebView2 hub = new WebView2();
    readonly WebView2 view = new WebView2();
    readonly bool test;
    Process service;
    int status = 1;

    DecayIndex(bool check) {
        test = check;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text = "DecayIndex  |  UK Urban Exploration";
        Size = new Size(1380, 880);
        MinimumSize = new Size(950, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(14,18,21);
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        hub.Dock = DockStyle.Fill;
        hub.DefaultBackgroundColor = BackColor;
        Controls.Add(hub);
        var bar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 42, BackColor = Color.FromArgb(23,29,24), Padding = new Padding(5,1,0,0) };
        var community = new Button { Text = "Community", Width = 138, Height = 33, FlatStyle = FlatStyle.Flat };
        var tools = new Button { Text = "Desktop finder", Width = 145, Height = 33, FlatStyle = FlatStyle.Flat };
        community.FlatAppearance.BorderSize = tools.FlatAppearance.BorderSize = 0;
        Action<bool> select = delegate(bool online) {
            hub.Visible = true;
            view.Visible = true;
            if (online) hub.BringToFront(); else view.BringToFront();
            bar.SendToBack();
            community.ForeColor = online ? Color.FromArgb(195,239,135) : Color.Silver;
            tools.ForeColor = !online ? Color.FromArgb(195,239,135) : Color.Silver;
        };
        community.Click += delegate { select(true); };
        tools.Click += delegate { select(false); };
        bar.Controls.Add(community);
        bar.Controls.Add(tools);
        Controls.Add(bar);
        select(!test);
        Shown += Start;
        FormClosed += delegate {
            if (service != null) {
                if (!service.HasExited) service.Kill();
                service.Dispose();
            }
        };
    }

    async void Start(object sender, EventArgs args) {
        try {
            var start = new ProcessStartInfo {
                FileName = Path.Combine(Root, "node.exe"),
                WorkingDirectory = Root,
                Arguments = "--use-system-ca server.mjs --desktop",
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
            };
            service = Process.Start(start);
            var ready = service.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready, Task.Delay(12000)) != ready)
                throw new Exception("Startup timed out.");
            var line = await ready ?? "";
            if (line == "DecayIndex  http://127.0.0.1:48732") Home = "http://127.0.0.1:48732/";
            if (line != "DecayIndex  " + Home.TrimEnd('/'))
                throw new Exception("Could not start the local service. Close other copies of DecayIndex and extract all files.");
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DecayIndex", "WebView");
            var env = await CoreWebView2Environment.CreateAsync(null, profile, null);
            await view.EnsureCoreWebView2Async(env);
            var core = view.CoreWebView2;
            {
                await hub.EnsureCoreWebView2Async(env);
                var online = hub.CoreWebView2;
                online.Settings.AreDevToolsEnabled = false;
                online.Settings.IsStatusBarEnabled = false;
                online.NavigationStarting += (s,e) => { e.Cancel = !e.Uri.StartsWith(Community, StringComparison.Ordinal); };
                online.NewWindowRequested += (s,e) => {
                    e.Handled = true;
                    Uri u;
                    if (Uri.TryCreate(e.Uri, UriKind.Absolute, out u) && u.Scheme == "https")
                        Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
                };
                if (test) {
                    var loaded = new TaskCompletionSource<bool>();
                    online.NavigationCompleted += (s,e) => { loaded.TrySetResult(e.IsSuccess); };
                    online.Navigate(Community);
                    if (await Task.WhenAny(loaded.Task, Task.Delay(25000)) != loaded.Task || !await loaded.Task) {
                        status = 3; Close(); return;
                    }
                    var valid = await online.ExecuteScriptAsync("!!document.querySelector('#auth')");
                    if (valid != "true") { status = 4; Close(); return; }
                } else online.Navigate(Community);
            }
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.NavigationStarting += (s,e) => { e.Cancel = !e.Uri.StartsWith(Home, StringComparison.Ordinal); };
            core.NewWindowRequested += (s,e) => {
                e.Handled = true;
                Uri u;
                if (Uri.TryCreate(e.Uri, UriKind.Absolute, out u) && u.Scheme == "https")
                    Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true });
            };
            core.NavigationCompleted += async (s,e) => {
                if (!test) return;
                var result = await core.ExecuteScriptAsync("!!document.querySelector('#scan, #unlock')");
                status = result == "true" ? 0 : 2;
                Close();
            };
            core.Navigate(Home);
            if (!test) status = 0;
        } catch (Exception e) {
            if (test) File.WriteAllText(Path.Combine(Root,"window-test.log"), e.ToString());
            if (!test && !IsDisposed) MessageBox.Show(e.Message + "\nCheck the WebView2 runtime or use DecayIndex.cmd.", "DecayIndex");
            Close();
        }
    }

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        var window = new DecayIndex(args.Length == 1 && args[0] == "--window-test");
        Application.Run(window);
        return window.status;
    }
}
