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
    const string Home = "http://127.0.0.1:48731/";
    readonly WebView2 view = new WebView2();
    readonly bool test;
    Process service;
    int status = 1;

    DecayIndex(bool check) {
        test = check;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Text = "DecayIndex  |  UK Explorer";
        Size = new Size(1380, 880);
        MinimumSize = new Size(950, 640);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(14,18,21);
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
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
                Arguments = "--use-system-ca server.mjs",
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true
            };
            service = Process.Start(start);
            var ready = service.StandardOutput.ReadLineAsync();
            if (await Task.WhenAny(ready, Task.Delay(12000)) != ready ||
                (await ready ?? "").IndexOf(Home.TrimEnd('/')) < 0)
                throw new Exception("Could not start the local service. Close other copies of DecayIndex and extract all files.");
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DecayIndex", "WebView");
            var env = await CoreWebView2Environment.CreateAsync(null, profile, null);
            await view.EnsureCoreWebView2Async(env);
            var core = view.CoreWebView2;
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
