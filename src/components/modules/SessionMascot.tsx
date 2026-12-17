import { useEffect, useRef, useState } from "react";
import { isTakeoverRunning, useAiTakeoverStore } from "@/services/aiTakeoverService";
import { useFocusedSession } from "@/store/panes";
import { useSftpPanelStore } from "@/store/sftp-panel";
import "./session-mascot.css";

const IDLE_DELAY = 2 * 60_000;

// 高频输入只记录时间，不触发渲染或反复创建定时器。
function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let lastActivity = performance.now();
    let timer: number | undefined;
    const check = () => {
      const remaining = IDLE_DELAY - (performance.now() - lastActivity);
      if (remaining > 0) {
        timer = window.setTimeout(check, remaining);
      } else {
        timer = undefined;
        setIdle(true);
      }
    };
    const wake = () => {
      lastActivity = performance.now();
      if (timer === undefined) {
        setIdle(false);
        timer = window.setTimeout(check, IDLE_DELAY);
      }
    };
    const events = ["keydown", "pointerdown", "pointermove", "wheel"];
    for (const event of events) window.addEventListener(event, wake, { passive: true, capture: true });
    check();
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, wake, true);
    };
  }, []);
  return idle;
}

function PhoneMascot() {
  const phase = useFocusedSession()?.connectionStatus.phase;
  const takeover = useAiTakeoverStore((state) => isTakeoverRunning(state.status));
  const transfer = useSftpPanelStore((state) => state.transferActive);
  const idle = useIdle();
  const offline = phase === "failed" || phase === "disconnected";
  const connecting = phase === "connecting" || phase === "authenticating" || phase === "reconnecting";
  const pose = offline ? "offline"
    : connecting ? "connecting"
    : takeover ? "takeover"
    : transfer ? "transfer"
    : idle ? "idle"
    : "scroll";

  return (
    <svg className="phone-mascot" data-pose={pose} viewBox="0 0 124 68"
      fill="none" stroke="currentColor" strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round">
      <path fill="var(--primary)" stroke="none" d="M4 57C4 49 12 44 20 48L34 55Q41 63 29 63H12Q4 63 4 57Z" />
      <g className="phone-mascot-head">
        <circle cx="31" cy="38" r="18.5" fill="var(--shell-surface)" />
        <path className="phone-mascot-eyes" d="M29 38h.1M39 32h.1" strokeWidth="4.2" />
        {offline ? (
          <path d="M36 44q1-4 5-3M35 27l5 1" strokeWidth="2.4" />
        ) : (
          <path className="phone-mascot-smile" d="M34 43q5 1 7-5" strokeWidth="2.2" />
        )}
        <g className="phone-mascot-yawn">
          <path d="M27 40q3 1 4-2M37 34q3 1 4-2" strokeWidth="2" />
          <ellipse cx="38" cy="42" rx="2" ry="3" fill="currentColor" stroke="none" />
        </g>
      </g>
      {/* 固定躯干和后腿，活动的手臂与前腿覆盖关节，抬起时也保持轮廓连贯。 */}
      <g fill="var(--shell-surface)">
        <path d="M75 44H55C44 44 35 48 35 55Q35 62 45 62H96C106 62 106 52 97 51Z" />
        <path className="phone-mascot-leg" d="M75 44C81 44 83 34 90 34S100 45 105 51C117 48 122 62 110 62H101C95 62 92 54 85 51" />
      </g>
      <g className="phone-mascot-arm">
        <g transform="rotate(-12 63 20)">
          <rect x="56" y="6" width="15" height="24" rx="3.5" fill="var(--primary)" stroke="none" />
          <circle cx="60.5" cy="10.5" r="1.6" fill="var(--primary-foreground)" stroke="none" />
        </g>
        <path fill="var(--shell-surface)" d="M42 47C49 43 58 41 62 33C64 29 60 25 65 22C71 19 77 25 74 35C71 44 63 51 55 53" />
        <path className="phone-mascot-thumb" d="M63 30q-3-1-3-5" strokeWidth="2.5" />
      </g>
    </svg>
  );
}

export function SessionMascot() {
  const space = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setVisible(entry.contentRect.height >= 76));
    observer.observe(space.current!);
    return () => observer.disconnect();
  }, []);

  // 仅使用树下方的空白。没有空间时卸载动画和事件监听，不增加滚动高度。
  return (
    <div ref={space} aria-hidden="true" className="pointer-events-none flex min-h-0 flex-1 select-none items-end justify-center overflow-hidden">
      {visible && <PhoneMascot />}
    </div>
  );
}
