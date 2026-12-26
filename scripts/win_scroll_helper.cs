using System;
using System.Runtime.InteropServices;
using System.Threading;

internal static class ScrollHelperProgram
{
    private const uint MOUSEEVENTF_WHEEL = 0x0800;
    private const int VK_ESCAPE = 0x1B;
    private const uint GA_ROOT = 2;

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    private static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    private static extern void mouse_event(
        uint dwFlags,
        int dx,
        int dy,
        int dwData,
        UIntPtr dwExtraInfo
    );

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(POINT pt);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    private static bool IsEscDown()
    {
        return (GetAsyncKeyState(VK_ESCAPE) & 0x8000) != 0;
    }

    private static void FocusTargetWindowUnderPoint(int x, int y)
    {
        try
        {
            POINT pt = new POINT { X = x, Y = y };
            IntPtr child = WindowFromPoint(pt);
            if (child == IntPtr.Zero) return;

            IntPtr root = GetAncestor(child, GA_ROOT);
            if (root == IntPtr.Zero) root = child;

            IntPtr fg = GetForegroundWindow();
            if (fg == root) return;

            uint dummy1, dummy2;
            uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy1) : 0;
            uint targetThread = GetWindowThreadProcessId(root, out dummy2);
            uint curThread = GetCurrentThreadId();

            bool attachedFg = false;
            bool attachedTarget = false;

            try
            {
                if (fgThread != 0 && fgThread != curThread)
                {
                    attachedFg = AttachThreadInput(curThread, fgThread, true);
                }
                if (targetThread != 0 && targetThread != curThread && targetThread != fgThread)
                {
                    attachedTarget = AttachThreadInput(curThread, targetThread, true);
                }
                SetForegroundWindow(root);
            }
            finally
            {
                if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
                if (attachedFg) AttachThreadInput(curThread, fgThread, false);
            }

            Thread.Sleep(40);
        }
        catch
        {
            // Ignore focus helper failures
        }
    }

    private static int Main(string[] args)
    {
        SetProcessDPIAware();

        if (args.Length == 0)
        {
            return 1;
        }

        string cmd = args[0].ToLowerInvariant();

        if (cmd == "check-esc")
        {
            Console.WriteLine(IsEscDown() ? "1" : "0");
            return 0;
        }

        if (cmd == "scroll" && args.Length >= 4)
        {
            if (IsEscDown())
            {
                Console.WriteLine("ESC");
                return 0;
            }

            int x = int.Parse(args[1]);
            int y = int.Parse(args[2]);
            int totalDelta = int.Parse(args[3]);
            bool focus = args.Length >= 5 && args[4].ToLowerInvariant() == "focus";

            SetCursorPos(x, y);
            if (focus)
            {
                FocusTargetWindowUnderPoint(x, y);
                SetCursorPos(x, y);
            }
            else
            {
                Thread.Sleep(12);
            }

            if (IsEscDown())
            {
                Console.WriteLine("ESC");
                return 0;
            }

            int sign = totalDelta < 0 ? -1 : 1;
            int remaining = Math.Abs(totalDelta);

            // Space individual 120-unit notches by 70ms so browsers/PDF viewers do NOT
            // trigger exponential "fast wheel spin" momentum acceleration that skips paragraphs!
            while (remaining > 0)
            {
                if (IsEscDown())
                {
                    Console.WriteLine("ESC");
                    return 0;
                }

                int step = remaining > 120 ? 120 : remaining;
                mouse_event(MOUSEEVENTF_WHEEL, 0, 0, sign * step, UIntPtr.Zero);
                remaining -= step;

                if (remaining > 0)
                {
                    Thread.Sleep(70);
                }
            }

            Console.WriteLine(IsEscDown() ? "ESC" : "OK");
            return 0;
        }

        return 1;
    }
}
