using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class PdfHelperProgram
{
    private const int FPDF_ANNOT = 0x01;
    private const int FPDF_PRINTING = 0x800;

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDF_InitLibrary();

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDF_DestroyLibrary();

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr FPDF_LoadDocument(byte[] file_path, byte[] password);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr FPDF_LoadMemDocument(IntPtr data_buf, int size, byte[] password);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDF_CloseDocument(IntPtr document);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern uint FPDF_GetLastError();

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int FPDF_GetPageCount(IntPtr document);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr FPDF_LoadPage(IntPtr document, int page_index);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDF_ClosePage(IntPtr page);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern double FPDF_GetPageWidth(IntPtr page);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern double FPDF_GetPageHeight(IntPtr page);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr FPDFBitmap_Create(int width, int height, int alpha);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int FPDFBitmap_FillRect(
        IntPtr bitmap,
        int left,
        int top,
        int width,
        int height,
        uint color
    );

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern IntPtr FPDFBitmap_GetBuffer(IntPtr bitmap);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int FPDFBitmap_GetStride(IntPtr bitmap);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDFBitmap_Destroy(IntPtr bitmap);

    [DllImport("pdfium.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FPDF_RenderPageBitmap(
        IntPtr bitmap,
        IntPtr page,
        int start_x,
        int start_y,
        int size_x,
        int size_y,
        int rotate,
        int flags
    );

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SetDllDirectory(string lpPathName);

    private static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;

        if (args.Length < 2)
        {
            Console.Error.WriteLine("Usage: win_pdf_helper.exe <inputPdfPath> <outputDir> [dpi]");
            return 2;
        }

        string inputPdf = args[0];
        string outputDir = args[1];
        int dpi = 200;
        if (args.Length >= 3)
        {
            int parsed;
            if (int.TryParse(args[2], out parsed) && parsed >= 72 && parsed <= 600)
            {
                dpi = parsed;
            }
        }

        if (!File.Exists(inputPdf))
        {
            Console.Error.WriteLine("Arquivo PDF nao encontrado: " + inputPdf);
            return 3;
        }

        Directory.CreateDirectory(outputDir);

        string exeDir = AppDomain.CurrentDomain.BaseDirectory;
        SetDllDirectory(exeDir);

        FPDF_InitLibrary();
        GCHandle pinnedBytes = default(GCHandle);
        IntPtr doc = IntPtr.Zero;

        try
        {
            byte[] utf8Path = Encoding.UTF8.GetBytes(inputPdf + "\0");
            doc = FPDF_LoadDocument(utf8Path, null);

            if (doc == IntPtr.Zero)
            {
                byte[] rawBytes = File.ReadAllBytes(inputPdf);
                pinnedBytes = GCHandle.Alloc(rawBytes, GCHandleType.Pinned);
                doc = FPDF_LoadMemDocument(pinnedBytes.AddrOfPinnedObject(), rawBytes.Length, null);
            }

            if (doc == IntPtr.Zero)
            {
                uint err = FPDF_GetLastError();
                if (err == 4)
                {
                    Console.Error.WriteLine("Este PDF esta protegido por senha.");
                }
                else
                {
                    Console.Error.WriteLine("Falha ao abrir documento PDF (codigo PDFium " + err + ").");
                }
                return 4;
            }

            int pageCount = FPDF_GetPageCount(doc);
            if (pageCount <= 0)
            {
                Console.Error.WriteLine("O PDF nao contem paginas validas.");
                return 5;
            }

            Console.WriteLine("TOTAL:" + pageCount);
            Console.Out.Flush();

            double scale = dpi / 72.0;
            const int maxDimensionPx = 3600;

            for (int i = 0; i < pageCount; i++)
            {
                IntPtr page = FPDF_LoadPage(doc, i);
                if (page == IntPtr.Zero)
                {
                    continue;
                }

                try
                {
                    double ptW = FPDF_GetPageWidth(page);
                    double ptH = FPDF_GetPageHeight(page);

                    int pxW = Math.Max(32, (int)Math.Round(ptW * scale));
                    int pxH = Math.Max(32, (int)Math.Round(ptH * scale));

                    if (pxW > maxDimensionPx || pxH > maxDimensionPx)
                    {
                        double clamp = (double)maxDimensionPx / Math.Max(pxW, pxH);
                        pxW = Math.Max(32, (int)Math.Round(pxW * clamp));
                        pxH = Math.Max(32, (int)Math.Round(pxH * clamp));
                    }

                    IntPtr fpdfBmp = FPDFBitmap_Create(pxW, pxH, 0);
                    if (fpdfBmp == IntPtr.Zero)
                    {
                        throw new OutOfMemoryException("Falha ao alocar bitmap para pagina " + (i + 1));
                    }

                    try
                    {
                        FPDFBitmap_FillRect(fpdfBmp, 0, 0, pxW, pxH, 0xFFFFFFFF);
                        FPDF_RenderPageBitmap(
                            fpdfBmp,
                            page,
                            0,
                            0,
                            pxW,
                            pxH,
                            0,
                            FPDF_ANNOT | FPDF_PRINTING
                        );

                        IntPtr buffer = FPDFBitmap_GetBuffer(fpdfBmp);
                        int stride = FPDFBitmap_GetStride(fpdfBmp);

                        string outPath = Path.Combine(
                            outputDir,
                            string.Format("page_{0:D4}.png", i + 1)
                        );

                        using (Bitmap gdiBmp = new Bitmap(
                            pxW,
                            pxH,
                            stride,
                            PixelFormat.Format32bppRgb,
                            buffer
                        ))
                        {
                            gdiBmp.Save(outPath, ImageFormat.Png);
                        }

                        Console.WriteLine(
                            string.Format("PAGE:{0}:{1}:{2}", i + 1, pageCount, outPath)
                        );
                        Console.Out.Flush();
                    }
                    finally
                    {
                        FPDFBitmap_Destroy(fpdfBmp);
                    }
                }
                finally
                {
                    FPDF_ClosePage(page);
                }
            }

            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("Erro ao renderizar PDF: " + ex.Message);
            return 1;
        }
        finally
        {
            if (doc != IntPtr.Zero)
            {
                FPDF_CloseDocument(doc);
            }
            if (pinnedBytes.IsAllocated)
            {
                pinnedBytes.Free();
            }
            FPDF_DestroyLibrary();
        }
    }
}
