#define UNICODE
#define _UNICODE
#include <windows.h>
#include <commctrl.h>
#include <gdiplus.h>
#include <algorithm>
#include <string>
#include "WizardStyle.h"

using namespace Gdiplus;

namespace {
// All painting and state changes happen on the NSIS UI thread.
ULONG_PTR token;
HWND bar;
UINT completeMessage;
constexpr UINT_PTR timerId = 0x4C54;
int displayed;
HWND panel;
std::wstring statusText;
std::wstring completedText;
bool dismissed;


// Unicode NSIS plugin stack. Consume all arguments even when using native UI.
struct Stack { Stack* next; WCHAR text[1]; };
std::wstring pop(Stack** stack) {
    Stack* item = *stack;
    if (!item) return {};
    *stack = item->next;
    std::wstring result(item->text);
    GlobalFree(item);
    return result;
}

// Same coordinates and diagonal cut as icons/LazyTerm.svg.
void drawMark(Graphics& g, int width, int height, Color background, int percent) {
    const float scale = min(width / 440.f, height / 282.f);
    g.TranslateTransform(width / 2.f - 64 * scale, height / 2.f - 63 * scale);
    g.ScaleTransform(scale, scale);
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    GraphicsPath path;
    path.AddLine(4, 12, 24, 12);
    path.AddBezier(24, 12, 24, 37, 36, 55, 56, 55);
    path.AddBezier(56, 55, 71, 55, 81, 44, 86, 29);
    Point top[] = {{86,29}, {65,29}, {70,12}, {124,12}, {119,29}, {106,29}};
    path.AddLines(top, 6);
    path.AddBezier(106, 29, 99, 56, 82, 74, 55, 74);
    path.AddBezier(55, 74, 23, 74, 4, 49, 4, 12);
    path.CloseFigure();

    const bool dark = background.GetGreen() < 128;
    SolidBrush track(dark ? Color(85,84,89) : Color(206,205,210));
    SolidBrush ink(dark ? Color(250,249,246) : Color(35,34,37));
    SolidBrush gap(background);
    g.FillPath(&track, &path);
    g.SetClip(RectF(0, 0, 4 + percent * 1.2f, 88));
    g.FillPath(&ink, &path);
    g.ResetClip();
    Point cut[] = {{83,0}, {92,0}, {49,88}, {40,88}};
    g.FillPolygon(&gap, cut, 4);
}

void paint(HWND window, bool brand) {
    PAINTSTRUCT ps;
    HDC dc = BeginPaint(window, &ps);
    RECT r;
    GetClientRect(window, &r);
    HDC buffer = CreateCompatibleDC(dc);
    HBITMAP bitmap = CreateCompatibleBitmap(dc, r.right, r.bottom);
    HGDIOBJ old = SelectObject(buffer, bitmap);
    {
        Graphics g(buffer);
        Color paper(250, 249, 246);
        g.Clear(paper);
        drawMark(g, r.right, r.bottom, paper, brand ? 100 : displayed);
        g.ResetTransform();
        g.SetTextRenderingHint(TextRenderingHintAntiAliasGridFit);
        float scale = min(r.right / 440.f, r.bottom / 282.f);
        Font font(L"Segoe UI", wizard::width / 496.f * 17.f,
                  FontStyleRegular, UnitPixel);
        StringFormat format;
        format.SetAlignment(StringAlignmentCenter);
        SolidBrush type(wizard::muted);
        WCHAR text[256]{};
        GetWindowText(window, text, 256);
        g.DrawString(text, -1, &font, PointF(r.right / 2.f, r.bottom / 2.f + 31 * scale), &format, &type);
    }
    BitBlt(dc, 0, 0, r.right, r.bottom, buffer, 0, 0, SRCCOPY);
    SelectObject(buffer, old);
    DeleteObject(bitmap);
    DeleteDC(buffer);
    EndPaint(window, &ps);
}

void removeCaption(HWND parent) {
    LONG style = GetWindowLong(parent, GWL_STYLE);
    SetWindowLong(parent, GWL_STYLE, style & ~WS_CAPTION);
    SetWindowPos(parent, nullptr, 0, 0, 0, 0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
}

// NSIS owns the modal loop and the decision to terminate the running app.
// Restyle only its exact confirmation, on the thread executing the section.
struct RunningPromptState {
    HHOOK hook{};
    std::wstring expected, title, warning, action;
};
thread_local RunningPromptState prompt;

void stopWatchingPrompt() {
    if (prompt.hook) UnhookWindowsHookEx(prompt.hook);
    prompt.hook = nullptr;
}

std::wstring promptText(std::wstring text) {
    // MessageBox can expand NSIS's LF into a Windows CRLF.
    text.erase(std::remove(text.begin(), text.end(), L'\r'), text.end());
    return text;
}

LRESULT CALLBACK promptProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_ERASEBKGND) return TRUE;
    if (msg == WM_PAINT) {
        PAINTSTRUCT ps{};
        HDC dc = BeginPaint(hwnd, &ps);
        FillRect(dc, &ps.rcPaint, wizard::background);
        EndPaint(hwnd, &ps);
        return 0;
    }
    if (msg == WM_CTLCOLORSTATIC || msg == WM_CTLCOLORBTN) {
        HDC dc = reinterpret_cast<HDC>(wp);
        SetBkColor(dc, wizard::paperRGB);
        SetTextColor(dc, RGB(82,80,86));
        return reinterpret_cast<LRESULT>(wizard::background);
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, promptProc, id);
    return DefSubclassProc(hwnd, msg, wp, lp);
}

LRESULT CALLBACK promptHeading(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_ERASEBKGND) return TRUE;
    if (msg == WM_PAINT) {
        paint(hwnd, true);
        return 0;
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, promptHeading, id);
    return DefSubclassProc(hwnd, msg, wp, lp);
}

void stylePrompt(HWND dialog) {
    HWND ok = GetDlgItem(dialog, IDOK);
    HWND cancel = GetDlgItem(dialog, IDCANCEL);
    if (!ok || !cancel || !wizard::isClass(dialog, L"#32770")) return;
    HWND message = nullptr;
    while ((message = FindWindowEx(dialog, message, L"Static", nullptr)) != nullptr) {
        WCHAR text[1024]{};
        if (GetWindowText(message, text, 1024) && promptText(text) == prompt.expected) break;
    }
    RECT bounds;
    if (!message || !GetWindowRect(wizard::root, &bounds)) return;
    stopWatchingPrompt();

    HWND heading = CreateWindowEx(0, L"STATIC", prompt.title.c_str(), WS_CHILD,
        0, 0, wizard::width, wizard::px(210), dialog, nullptr, GetModuleHandle(nullptr), nullptr);
    if (!heading || !SetWindowSubclass(heading, promptHeading, 1, 0) ||
        !SetWindowSubclass(dialog, promptProc, 1, 0)) {
        if (heading) DestroyWindow(heading);
        return;
    }
    SetWindowLong(dialog, GWL_STYLE, (GetWindowLong(dialog, GWL_STYLE) & ~WS_CAPTION) | WS_CLIPCHILDREN);
    SetWindowLong(dialog, GWL_EXSTYLE, GetWindowLong(dialog, GWL_EXSTYLE) & ~WS_EX_DLGMODALFRAME);
    SetWindowPos(dialog, nullptr, bounds.left, bounds.top, wizard::width, wizard::height,
                 SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
    ShowWindow(heading, SW_SHOWNOACTIVATE);
    SetWindowLong(message, GWL_STYLE, (GetWindowLong(message, GWL_STYLE) & ~SS_TYPEMASK) | SS_CENTER);
    SendMessage(message, WM_SETFONT, reinterpret_cast<WPARAM>(wizard::body), FALSE);
    SetWindowText(message, prompt.warning.c_str());
    wizard::move(message, 86, 211, 324, 74);
    SetWindowText(ok, prompt.action.c_str());
    SetProp(ok, L"LazyTerm.Primary", reinterpret_cast<HANDLE>(1));
    wizard::action(ok);
    wizard::action(cancel);
    int top = wizard::height - wizard::px(63);
    MoveWindow(ok, (wizard::width - wizard::px(126))/2, top, wizard::px(126), wizard::px(42), TRUE);
    MoveWindow(cancel, wizard::width - wizard::px(126), top, wizard::px(104), wizard::px(42), TRUE);
    RedrawWindow(dialog, nullptr, nullptr, RDW_INVALIDATE | RDW_ALLCHILDREN);
}

LRESULT CALLBACK onPromptActivate(int code, WPARAM wp, LPARAM lp) {
    if (code == HCBT_ACTIVATE) stylePrompt(reinterpret_cast<HWND>(wp));
    return CallNextHookEx(nullptr, code, wp, lp);
}

void dismiss(HWND parent) {
    dismissed = true;
    if (panel) DestroyWindow(panel);
    panel = nullptr;
    for (HWND child = GetWindow(parent, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        if (RemoveProp(child, L"LazyTerm.RestoreClipping"))
            SetWindowLong(child, GWL_STYLE, GetWindowLong(child, GWL_STYLE) & ~WS_CLIPSIBLINGS);
    }
    RedrawWindow(parent, nullptr, nullptr, RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN);
}

// Keep navigation available whenever the installer enables it. In particular
// Tauri can wait for Next after copying files, before showing shortcut options.
void layoutPanel(HWND parent) {
    if (!panel) return;
    const bool footer = displayed == 100 || IsWindowEnabled(GetDlgItem(parent, IDCANCEL));
    RECT r;
    GetClientRect(parent, &r);
    if (footer) {
        RECT button;
        if (GetWindowRect(GetDlgItem(parent, IDOK), &button)) {
            MapWindowPoints(nullptr, parent, reinterpret_cast<POINT*>(&button), 2);
            r.bottom = max(0L, button.top - (r.bottom - button.bottom));
        }
    }
    MoveWindow(panel, 0, 0, r.right, r.bottom, TRUE);
}

LRESULT CALLBACK panelProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR welcome) {
    if (msg == WM_ERASEBKGND) return TRUE;
    if (msg == WM_PAINT) {
        paint(hwnd, welcome != 0);
        return 0;
    }
    if (msg == WM_LBUTTONDOWN && (welcome || HIWORD(lp) < wizard::px(42))) {
        ReleaseCapture();
        SendMessage(wizard::root, WM_NCLBUTTONDOWN, HTCAPTION, GetMessagePos());
        return 0;
    }
    if (!welcome && msg == WM_SETCURSOR) {
        SetCursor(LoadCursor(nullptr, IDC_HAND));
        return TRUE;
    }
    if (!welcome && msg == WM_LBUTTONUP) {
        HWND details = GetDlgItem(GetParent(bar), 1027);
        dismiss(GetParent(hwnd));
        if (IsWindowVisible(details)) SendMessage(details, BM_CLICK, 0, 0);
        return 0;
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, panelProc, id);
    return DefSubclassProc(hwnd, msg, wp, lp);
}

// Place the artwork above the existing controls, so native error and details
// views can be restored without reconstructing the page or losing its log.
HWND present(HWND parent, const WCHAR* label, bool welcome) {
    HWND view = CreateWindowEx(0, L"STATIC", label, WS_CHILD | WS_CLIPSIBLINGS | SS_NOTIFY,
        0, 0, 0, 0, parent, nullptr, GetModuleHandle(nullptr), nullptr);
    if (!view || !SetWindowSubclass(view, panelProc, 1, welcome)) {
        if (view) DestroyWindow(view);
        return nullptr;
    }
    for (HWND child = GetWindow(parent, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        LONG style = GetWindowLong(child, GWL_STYLE);
        if (!(style & WS_CLIPSIBLINGS) &&
            SetProp(child, L"LazyTerm.RestoreClipping", reinterpret_cast<HANDLE>(1)))
            SetWindowLong(child, GWL_STYLE, style | WS_CLIPSIBLINGS);
    }
    RECT r;
    GetClientRect(parent, &r);
    SetWindowPos(view, HWND_TOP, 0, 0, r.right, r.bottom, SWP_SHOWWINDOW | SWP_NOACTIVATE);
    UpdateWindow(view);
    return view;
}

// MUI creates a fresh child dialog for each step. Recognise the native controls
// rather than relying on a page number (upgrades and passive mode skip steps).
void stylePage(HWND page) {
    using namespace wizard;
    if (!IsWindowVisible(page) || GetProp(page, L"LazyTerm.Styled")) return;
    HWND directory = GetDlgItem(page, 1019);
    HWND browse = GetDlgItem(page, 1001);
    HWND path = GetDlgItem(page, 1000);
    HWND location = GetDlgItem(page, 1029);
    HWND bitmap = nullptr, info = nullptr, options[2]{};
    int count = 0;
    bool radio = false;
    for (HWND child = GetWindow(page, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        LONG style = GetWindowLong(child, GWL_STYLE);
        if (isClass(child, L"Static")) {
            if ((style & SS_TYPEMASK) == SS_BITMAP) bitmap = child;
            else if (GetWindowTextLength(child)) info = child;
        } else if (isClass(child, L"Button")) {
            LONG type = style & BS_TYPEMASK;
            if (type == BS_AUTORADIOBUTTON || type == BS_RADIOBUTTON) radio = true;
            else if (type != BS_AUTOCHECKBOX && type != BS_CHECKBOX) continue;
            if (count < 2) options[count++] = child;
        }
    }
    const bool finish = bitmap && count == 2;
    const bool maintenance = !bitmap && radio && count == 2;
    const bool folder = directory && browse && GetDlgItem(page, 1020);
    const bool uninstall = location && path && count == 1;
    const bool progress = isClass(GetDlgItem(page, 1004), PROGRESS_CLASS);
    if (!folder && !uninstall && !finish && !maintenance && !progress) return;
    SetProp(page, L"LazyTerm.Styled", reinterpret_cast<HANDLE>(1));
    SetWindowSubclass(page, surfaceProc, 2, 0);
    if (progress) {
        ShowWindow(GetDlgItem(root, 1037), SW_SHOWNOACTIVATE);
        ShowWindow(GetDlgItem(root, 1038), SW_SHOWNOACTIVATE);
        action(GetDlgItem(page, 1027));
        return;
    }

    HWND title = GetDlgItem(root, 1037);
    WCHAR label[256]{};
    GetWindowText(title, label, 256);
    if (finish) lstrcpyn(label, completedText.c_str(), 256);
    if (!label[0]) return;
    ShowWindow(title, SW_HIDE);
    ShowWindow(GetDlgItem(root, 1038), SW_HIDE);
    SetWindowPos(page, HWND_TOP, 0, 0, width, height-px(72), SWP_NOACTIVATE);
    for (HWND child = GetWindow(page, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
        if (child != bitmap) SendMessage(child, WM_SETFONT, reinterpret_cast<WPARAM>(body), FALSE);
    }
    for (int i = 0; i < count; ++i) action(options[i]);

    if (folder) {
        // Destination, editable path, Browse and both live disk-space values.
        ShowWindow(GetDlgItem(page, 1006), SW_HIDE);
        ShowWindow(GetDlgItem(page, 1020), SW_HIDE);
        move(directory, 48, 171, 296, 26);
        move(browse, 352, 165, 96, 38);
        action(browse);
        move(GetDlgItem(page, 1023), 48, 217, 400, 21);
        move(GetDlgItem(page, 1024), 48, 241, 400, 21);
    } else if (uninstall) {
        move(GetDlgItem(page, 1006), 48, 135, 400, 52);
        move(location, 48, 191, 400, 19);
        move(path, 48, 213, 400, 24);
        move(options[0], 48, 250, 400, 30);
    } else if (maintenance) {
        move(info, 40, 117, 416, 98);
        move(options[0], 40, 216, 416, 34);
        move(options[1], 40, 252, 416, 42);
    } else {
        // Keep the real Run / Desktop checkbox handles and reboot alternatives.
        ShowWindow(bitmap, SW_HIDE);
        for (HWND child = GetWindow(page, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
            if (isClass(child, L"Static") && (!radio || child != info)) ShowWindow(child, SW_HIDE);
        }
        if (radio) move(info, 48, 132, 400, 70);
        int inset = radio ? 48 : 141;
        move(options[0], inset, 205, 496-2*inset, 31);
        move(options[1], inset, 240, 496-2*inset, 31);
    }
    HWND heading = CreateWindowEx(0, L"STATIC", label, WS_CHILD | SS_NOTIFY,
        0, 0, width, px(finish && !radio ? 195 : maintenance ? 112 : 128),
        page, nullptr, GetModuleHandle(nullptr), nullptr);
    if (heading) {
        SetWindowSubclass(heading, panelProc, 1, TRUE);
        ShowWindow(heading, SW_SHOWNOACTIVATE);
    }
    RedrawWindow(page, nullptr, nullptr, RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN);
}

void refreshPage(HWND parent) {
    HWND page = nullptr;
    while ((page = FindWindowEx(parent, page, L"#32770", nullptr)) != nullptr)
        stylePage(page);
}

void advance(HWND parent, int finalFrame) {
    refreshPage(parent);
    if (dismissed) return;
    if (!bar) {
        HWND page = nullptr;
        while ((page = FindWindowEx(parent, page, L"#32770", nullptr)) != nullptr) {
            HWND progress = GetDlgItem(page, 1004);
            WCHAR type[64];
            if (!progress || !IsWindowVisible(progress) || !GetDlgItem(page, 1027) ||
                !GetClassName(progress, type, 64) || lstrcmpi(type, PROGRESS_CLASS)) continue;
            bar = progress;
            panel = present(parent, statusText.c_str(), false);
            layoutPanel(parent);
            break;
        }
    }
    if (!panel) return;
    if (!IsWindow(bar) || !IsWindowVisible(bar) || IsWindowVisible(GetDlgItem(GetParent(bar), 1016))) {
        dismiss(parent);
        return;
    }
    if (displayed == 100) return;

    if (finalFrame) {
        displayed = min(100, displayed + finalFrame);
        if (displayed == 100) {
            SetWindowText(panel, completedText.c_str());
            layoutPanel(parent);
        }
    } else {
        PBRANGE range{};
        SendMessage(bar, PBM_GETRANGE, FALSE, reinterpret_cast<LPARAM>(&range));
        int pos = static_cast<int>(SendMessage(bar, PBM_GETPOS, 0, 0));
        if (range.iHigh <= range.iLow) return;
        int target = min(99, MulDiv(pos - range.iLow, 100, range.iHigh - range.iLow));
        if (target <= displayed) return;
        displayed += (target - displayed + 3) / 4;
    }
    InvalidateRect(panel, nullptr, FALSE);
    UpdateWindow(panel);
}

LRESULT CALLBACK wizardProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_PARENTNOTIFY && LOWORD(wp) == WM_CREATE)
        PostMessage(hwnd, WM_TIMER, timerId, 0);
    if (msg == completeMessage && !wp) {
        dismiss(hwnd);
        return 0;
    }
    if (msg == completeMessage || (msg == WM_TIMER && wp == timerId)) {
        advance(hwnd, msg == completeMessage ? static_cast<int>(wp) : 0);
        return panel ? displayed : 0;
    }
    if (msg == WM_SIZE && panel && wp != SIZE_MINIMIZED) layoutPanel(hwnd);
    if (msg == WM_NCDESTROY) {
        KillTimer(hwnd, timerId);
        RemoveWindowSubclass(hwnd, wizardProc, id);
        wizard::release();
        GdiplusShutdown(token);
    }
    return DefSubclassProc(hwnd, msg, wp, lp);
}
}

// NSIS x86 Unicode plugin ABI. /NOUNLOAD keeps the callbacks alive until exit.
extern "C" __declspec(dllexport) void __cdecl Init(HWND parent, int, WCHAR*, Stack** stack, void*) {
    statusText = pop(stack);
    completedText = pop(stack);
    HIGHCONTRAST hc{sizeof(hc)};
    if (!parent || (SystemParametersInfo(SPI_GETHIGHCONTRAST, sizeof(hc), &hc, 0)
                    && (hc.dwFlags & HCF_HIGHCONTRASTON))) return;
    GdiplusStartupInput input;
    if (GdiplusStartup(&token, &input, nullptr) != Ok) return;
    completeMessage = RegisterWindowMessage(L"LazyTerm.Progress.Complete");
    if (!completeMessage || !SetWindowSubclass(parent, wizardProc, 1, 0)) {
        completeMessage = 0;
        GdiplusShutdown(token);
        return;
    }
    removeCaption(parent);
    wizard::frame(parent);
    SetTimer(parent, timerId, 20, nullptr);
}

extern "C" __declspec(dllexport) void __cdecl Welcome(HWND parent, int, WCHAR*, Stack** stack, void*) {
    HWND page = reinterpret_cast<HWND>(wcstoul(pop(stack).c_str(), nullptr, 0));
    auto name = pop(stack);
    if (completeMessage && IsChild(parent, page)) {
        SetProp(page, L"LazyTerm.Styled", reinterpret_cast<HANDLE>(1));
        MoveWindow(page, 0, 0, wizard::width, wizard::height - wizard::px(72), TRUE);
        present(page, name.c_str(), true);
    }
}

extern "C" __declspec(dllexport) void __cdecl RunningPrompt(HWND parent, int, WCHAR*, Stack** stack, void*) {
    stopWatchingPrompt();
    prompt.expected = promptText(pop(stack));
    prompt.title = pop(stack);
    prompt.warning = pop(stack);
    prompt.action = pop(stack);
    if (completeMessage && parent == wizard::root && !prompt.expected.empty())
        prompt.hook = SetWindowsHookEx(WH_CBT, onPromptActivate, nullptr, GetCurrentThreadId());
}

extern "C" __declspec(dllexport) void __cdecl EndPrompt(HWND, int, WCHAR*, Stack**, void*) {
    stopWatchingPrompt();
}

extern "C" __declspec(dllexport) void __cdecl Dismiss(HWND parent, int, WCHAR*, Stack**, void*) {
    if (completeMessage) SendMessage(parent, completeMessage, 0, 0);
}

extern "C" __declspec(dllexport) void __cdecl Complete(HWND parent, int, WCHAR*, Stack**, void*) {
    if (!completeMessage) return;
    for (int i = 0; i < 20; ++i) {
        LRESULT percent = SendMessage(parent, completeMessage, 5, 0);
        if (!percent) return;
        if (percent == 100) break;
        Sleep(16);
    }
    Sleep(200);
}

extern "C" __declspec(dllexport) void __cdecl CompleteNow(HWND parent, int, WCHAR*, Stack**, void*) {
    if (completeMessage) SendMessage(parent, completeMessage, 100, 0);
}
