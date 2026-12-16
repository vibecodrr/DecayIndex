using System;
using System.IO;
using System.Diagnostics;

class DecayIndex {
    static int Main(string[] args) {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        try {
            var start = new ProcessStartInfo {
                FileName = Path.Combine(root, "node.exe"),
                WorkingDirectory = root,
                Arguments = args.Length == 1 && args[0] == "--test" ? "--test test.mjs" : "server.mjs --open",
                UseShellExecute = false
            };
            using (var app = Process.Start(start)) {
                app.WaitForExit();
                if (app.ExitCode == 0) return 0;
            }
        } catch (Exception e) {
            Console.Error.WriteLine(e.Message);
        }
        Console.Error.WriteLine("Check that the ZIP was extracted completely and no other copy is running.");
        if (!Console.IsInputRedirected) Console.ReadLine();
        return 1;
    }
}
