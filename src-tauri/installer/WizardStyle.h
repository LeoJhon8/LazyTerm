#pragma once

// The NSIS dialog still owns focus, default actions, validation and option state.
// Only its window frame, painting and placement of the existing controls change.
namespace wizard {
using namespace Gdiplus;
constexpr COLORREF paperRGB = RGB(250,249,246);
const Color paper(250,249,246), ink(35,34,37), muted(82,80,86);
HBRUSH background;
HFONT body;
HWND root;
int width, height;

int px(int value) { return MulDiv(value, width, 496); }

void move(HWND control, int x, int y, int w, int h) {
    if (control) MoveWindow(control, px(x), px(y), px(w), px(h), TRUE);
}

bool isClass(HWND hwnd, const wchar_t* name) {
    WCHAR type[64]{};
    return GetClassName(hwnd, type, 64) && !lstrcmpi(type, name);
}

void roundRect(Graphics& g, RectF box, float radius, Color color) {
    GraphicsPath path;
    float d = radius * 2;
    path.AddArc(box.X, box.Y, d, d, 180, 90);
    path.AddArc(box.GetRight()-d, box.Y, d, d, 270, 90);
    path.AddArc(box.GetRight()-d, box.GetBottom()-d, d, d, 0, 90);
    path.AddArc(box.X, box.GetBottom()-d, d, d, 90, 90);
    path.CloseFigure();
    SolidBrush brush(color);
    g.FillPath(&brush, &path);
}

void paintAction(HWND hwnd, HDC dc, bool hover) {
    RECT r;
    GetClientRect(hwnd, &r);
    Graphics g(dc);
    g.Clear(paper);
    if (!IsWindowEnabled(hwnd) && GetParent(hwnd) == root && GetDlgCtrlID(hwnd) != IDOK) return;
    g.SetSmoothingMode(SmoothingModeAntiAlias);
    g.SetTextRenderingHint(TextRenderingHintAntiAliasGridFit);
    bool primary = GetDlgCtrlID(hwnd) == IDOK &&
                   (GetParent(hwnd) == root || GetProp(hwnd, L"LazyTerm.Primary"));
    bool enabled = IsWindowEnabled(hwnd);
    bool pushed = (SendMessage(hwnd, BM_GETSTATE, 0, 0) & BST_PUSHED) != 0;
    bool focus = GetFocus() == hwnd && !(SendMessage(hwnd, WM_QUERYUISTATE, 0, 0) & UISF_HIDEFOCUS);
    float s = width / 496.f;
    RectF box(0, 0, static_cast<float>(r.right), static_cast<float>(r.bottom));
    const LONG kind = GetWindowLong(hwnd, GWL_STYLE) & BS_TYPEMASK;
    const bool radio = kind == BS_RADIOBUTTON || kind == BS_AUTORADIOBUTTON;
    const bool choice = radio || kind == BS_CHECKBOX || kind == BS_AUTOCHECKBOX;
    if (focus) roundRect(g, box, 11*s, Color(139,137,145));
    box.Inflate(-2*s, -2*s);
    if (focus) roundRect(g, box, 9*s, paper);
    box.Inflate(-1*s, -1*s);
    if (choice) {
        const bool checked = SendMessage(hwnd, BM_GETCHECK, 0, 0) == BST_CHECKED;
        const float center = box.GetBottom() - box.Height/2;
        RectF mark(6*s, center-7*s, 14*s, 14*s);
        const Color edge = !enabled ? Color(193,191,190) :
                           checked || hover ? ink : Color(148,146,145);
        roundRect(g, mark, radio ? 7*s : 4*s, edge);
        if (!checked || radio) {
            const float inset = checked ? 4*s : 1.2f*s;
            mark.Inflate(-inset, -inset);
            roundRect(g, mark, radio ? mark.Width/2 : 3*s, paper);
        } else {
            Pen tick(paper, 1.6f*s);
            tick.SetLineCap(LineCapRound, LineCapRound, DashCapRound);
            PointF points[] = {{9.5f*s,center},{12*s,center+2.5f*s},{17*s,center-3*s}};
            g.DrawLines(&tick, points, 3);
        }
        box.X += 24*s;
        box.Width -= 24*s;
    } else if (primary)
        roundRect(g, box, 8*s, !enabled ? Color(203,201,200) :
                  pushed ? Color(16,15,18) : hover ? Color(61,60,65) : ink);
    else if ((hover && enabled) || GetParent(hwnd) != root)
        roundRect(g, box, 8*s, pushed ? Color(220,218,215) : Color(235,233,230));
    WCHAR label[256]{};
    GetWindowText(hwnd, label, 256);
    std::wstring text(label);
    auto first = text.find_first_not_of(L"< ");
    if (first != std::wstring::npos) text = text.substr(first, text.find_last_not_of(L"> ") - first + 1);
    Font font(L"Segoe UI", 13.f*s, FontStyleRegular, UnitPixel);
    StringFormat format;
    format.SetAlignment(choice ? StringAlignmentNear : StringAlignmentCenter);
    format.SetLineAlignment(StringAlignmentCenter);
    format.SetHotkeyPrefix((SendMessage(hwnd, WM_QUERYUISTATE, 0, 0) & UISF_HIDEACCEL)
                            ? HotkeyPrefixHide : HotkeyPrefixShow);
    SolidBrush type(primary ? paper : enabled ? muted : Color(167,165,163));
    g.DrawString(text.c_str(), -1, &font, box, &format, &type);
}

LRESULT CALLBACK actionProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR hover) {
    if (msg == WM_ERASEBKGND) return TRUE;
    if (msg == WM_PAINT || msg == WM_PRINTCLIENT) {
        PAINTSTRUCT ps{};
        HDC dc = msg == WM_PAINT ? BeginPaint(hwnd, &ps) : reinterpret_cast<HDC>(wp);
        paintAction(hwnd, dc, hover != 0);
        if (msg == WM_PAINT) EndPaint(hwnd, &ps);
        return 0;
    }
    if ((msg == WM_MOUSEMOVE && !hover) || msg == WM_MOUSELEAVE) {
        if (!hover) {
            TRACKMOUSEEVENT event{sizeof(event), TME_LEAVE, hwnd, 0};
            TrackMouseEvent(&event);
        }
        SetWindowSubclass(hwnd, actionProc, id, msg == WM_MOUSEMOVE);
        InvalidateRect(hwnd, nullptr, FALSE);
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, actionProc, id);
    LRESULT result = DefSubclassProc(hwnd, msg, wp, lp);
    if (msg == BM_SETSTATE || msg == BM_SETCHECK || msg == WM_ENABLE || msg == WM_SETTEXT ||
        msg == WM_SETFOCUS || msg == WM_KILLFOCUS || msg == WM_UPDATEUISTATE)
        InvalidateRect(hwnd, nullptr, FALSE);
    return result;
}

void action(HWND button) {
    if (button) SetWindowSubclass(button, actionProc, 1, 0);
}

LRESULT CALLBACK surfaceProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_ERASEBKGND) {
        RECT r;
        GetClientRect(hwnd, &r);
        FillRect(reinterpret_cast<HDC>(wp), &r, background);
        return TRUE;
    }
    if (msg == WM_CTLCOLORDLG || msg == WM_CTLCOLORSTATIC || msg == WM_CTLCOLORBTN) {
        HDC dc = reinterpret_cast<HDC>(wp);
        SetBkColor(dc, paperRGB);
        SetTextColor(dc, RGB(82,80,86));
        return reinterpret_cast<LRESULT>(background);
    }
    if (msg == WM_LBUTTONDOWN) {
        ReleaseCapture();
        SendMessage(root, WM_NCLBUTTONDOWN, HTCAPTION, GetMessagePos());
        return 0;
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, surfaceProc, id);
    return DefSubclassProc(hwnd, msg, wp, lp);
}

// MUI calls ShowWindow again when leaving a full-window page. Keep its
// decoration handles valid for those calls, but outside the custom layout.
LRESULT CALLBACK decorationProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_WINDOWPOSCHANGING) {
        auto* pos = reinterpret_cast<WINDOWPOS*>(lp);
        pos->flags &= ~SWP_SHOWWINDOW;
        pos->flags |= SWP_NOMOVE | SWP_NOSIZE;
    }
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(hwnd, decorationProc, id);
    return DefSubclassProc(hwnd, msg, wp, lp);
}

void hideDecorations(HWND parent) {
    for (HWND part = GetWindow(parent, GW_CHILD); part; part = GetWindow(part, GW_HWNDNEXT)) {
        switch (GetDlgCtrlID(part)) {
        case 1028: case 1256: // branding background and text
        case 1034: case 1039: case 1046: // header background, icon and bitmap
        case 1035: case 1036: case 1045: // footer, header and full-window separators
            break;
        default:
            continue;
        }
        SetWindowPos(part, nullptr, -1, -1, 0, 0, SWP_NOZORDER | SWP_NOACTIVATE | SWP_HIDEWINDOW);
        SetWindowSubclass(part, decorationProc, 1, 0);
    }
}

void frame(HWND parent) {
    root = parent;
    RECT r;
    GetClientRect(parent, &r);
    width = r.right;
    height = r.bottom;
    background = CreateSolidBrush(paperRGB);
    body = CreateFont(-px(13), 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                      OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
                      DEFAULT_PITCH, L"Segoe UI");
    SetWindowSubclass(parent, surfaceProc, 2, 0);
    hideDecorations(parent);
    for (int id : {IDOK, IDCANCEL, 3}) {
        HWND button = GetDlgItem(parent, id);
        action(button);
        int w = px(id == IDOK ? 126 : 104);
        int x = id == IDOK ? (width-w)/2 : id == 3 ? px(22) : width-px(22)-w;
        MoveWindow(button, x, height-px(63), w, px(42), TRUE);
    }
}

void release() {
    DeleteObject(body);
    DeleteObject(background);
}
}
