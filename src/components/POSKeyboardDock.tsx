import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft } from 'lucide-react';
import { playKeySound } from '../lib/keySound';

export interface POSKeyboardActions {
  onSearchKey: (key: string) => void;
  onNumpadKey: (key: string) => void;
  onNumpadEnter: () => void;
}

interface POSKeyboardDockProps {
  mode: 'search' | 'numpad';
  bottomNavHeight: number;
  goEnabled: boolean;
  enterLabel: string;
  actionsRef: React.RefObject<POSKeyboardActions>;
}

const NUM_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const QWERTY_ROW1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
const QWERTY_ROW2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'];
const QWERTY_ROW3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'];

function microTick() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(6);
    }
  } catch {
    // ignore on devices without vibration permission
  }
}

/**
 * Memoized, zero-latency POS Touch Keyboard & Numpad Dock.
 * Uses onPointerDown (0ms response on touch-down) instead of onClick (80-150ms delay),
 * avoids expensive shadows/blurs per key, and supports hold-to-repeat Backspace.
 */
export const POSKeyboardDock: React.FC<POSKeyboardDockProps> = React.memo(
  ({ mode, bottomNavHeight, goEnabled, enterLabel, actionsRef }) => {
    const repeatTimerRef = useRef<number | null>(null);
    const repeatIntervalRef = useRef<number | null>(null);

    const stopRepeat = useCallback(() => {
      if (repeatTimerRef.current !== null) {
        window.clearTimeout(repeatTimerRef.current);
        repeatTimerRef.current = null;
      }
      if (repeatIntervalRef.current !== null) {
        window.clearInterval(repeatIntervalRef.current);
        repeatIntervalRef.current = null;
      }
    }, []);

    useEffect(() => stopRepeat, [stopRepeat, mode]);

    const pressSearch = (e: React.PointerEvent, key: string) => {
      e.preventDefault();
      microTick();
      playKeySound(key === 'ENTER' ? 'enter' : key === 'CLEAR' || key === 'HIDE' ? 'back' : 'key');
      actionsRef.current.onSearchKey(key);
    };

    const startSearchBack = (e: React.PointerEvent) => {
      e.preventDefault();
      microTick();
      playKeySound('back');
      actionsRef.current.onSearchKey('BACK');
      stopRepeat();
      repeatTimerRef.current = window.setTimeout(() => {
        repeatIntervalRef.current = window.setInterval(() => {
          playKeySound('back');
          actionsRef.current.onSearchKey('BACK');
        }, 65);
      }, 340);
    };

    const pressNumpad = (e: React.PointerEvent, key: string) => {
      e.preventDefault();
      microTick();
      playKeySound(key === 'CLEAR' ? 'back' : 'key');
      actionsRef.current.onNumpadKey(key);
    };

    const startNumpadBack = (e: React.PointerEvent) => {
      e.preventDefault();
      microTick();
      playKeySound('back');
      actionsRef.current.onNumpadKey('BACK');
      stopRepeat();
      repeatTimerRef.current = window.setTimeout(() => {
        repeatIntervalRef.current = window.setInterval(() => {
          playKeySound('back');
          actionsRef.current.onNumpadKey('BACK');
        }, 70);
      }, 340);
    };

    const pressEnter = (e: React.PointerEvent) => {
      e.preventDefault();
      microTick();
      playKeySound('enter');
      actionsRef.current.onNumpadEnter();
    };

    return createPortal(
      <div
        data-pos-dock="true"
        style={{ bottom: `${bottomNavHeight}px` }}
        className={`fixed inset-x-0 lg:left-64 z-40 bg-slate-100 border-t-2 border-slate-300 shadow-[0_-8px_22px_rgba(15,23,42,0.18)] no-print ${
          bottomNavHeight === 0 ? 'safe-bottom' : ''
        }`}
      >
        <div className="max-w-lg mx-auto px-1 pt-1.5 pb-1.5 select-none touch-manipulation">
          {mode === 'numpad' ? (
            <div className="grid grid-cols-4 gap-1">
              {['1', '2', '3'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => pressNumpad(e, k)}
                  className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onPointerDown={startNumpadBack}
                onPointerUp={stopRepeat}
                onPointerCancel={stopRepeat}
                onPointerLeave={stopRepeat}
                className="h-12 rounded-xl bg-slate-200 text-slate-800 font-black text-base active:bg-slate-300 touch-manipulation"
              >
                ⌫
              </button>

              {['4', '5', '6'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => pressNumpad(e, k)}
                  className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onPointerDown={(e) => pressNumpad(e, 'CLEAR')}
                className="h-12 rounded-xl bg-rose-100 text-rose-700 font-extrabold text-xs active:bg-rose-200 touch-manipulation"
              >
                CLR
              </button>

              {['7', '8', '9'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => pressNumpad(e, k)}
                  className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
                >
                  {k}
                </button>
              ))}
              <button
                type="button"
                onPointerDown={pressEnter}
                className="row-span-2 rounded-xl bg-emerald-600 active:bg-emerald-700 text-white font-black text-xs flex flex-col items-center justify-center gap-0.5 touch-manipulation"
              >
                <CornerDownLeft className="w-5 h-5" />
                <span className="text-[11px] leading-tight">ENTER</span>
                <span className="text-[9px] font-bold opacity-90">{enterLabel}</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => pressNumpad(e, '.')}
                className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-xl active:bg-blue-100 touch-manipulation"
              >
                .
              </button>
              <button
                type="button"
                onPointerDown={(e) => pressNumpad(e, '0')}
                className="col-span-2 h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
              >
                0
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="grid grid-cols-10 gap-[3px]">
                {NUM_ROW.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onPointerDown={(e) => pressSearch(e, k)}
                    className="h-10 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-sm active:bg-blue-100 touch-manipulation"
                  >
                    {k}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-10 gap-[3px]">
                {QWERTY_ROW1.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onPointerDown={(e) => pressSearch(e, k)}
                    className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                  >
                    {k}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-9 gap-[3px]">
                {QWERTY_ROW2.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onPointerDown={(e) => pressSearch(e, k)}
                    className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                  >
                    {k}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-10 gap-[3px]">
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, 'CLEAR')}
                  className="h-11 rounded-lg bg-rose-100 text-rose-700 font-black text-[10px] active:bg-rose-200 touch-manipulation"
                >
                  CLR
                </button>
                {QWERTY_ROW3.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onPointerDown={(e) => pressSearch(e, k)}
                    className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                  >
                    {k}
                  </button>
                ))}
                <button
                  type="button"
                  onPointerDown={startSearchBack}
                  onPointerUp={stopRepeat}
                  onPointerCancel={stopRepeat}
                  onPointerLeave={stopRepeat}
                  className="col-span-2 h-11 rounded-lg bg-slate-200 text-slate-800 font-black text-base active:bg-slate-300 touch-manipulation"
                >
                  ⌫
                </button>
              </div>
              <div className="grid grid-cols-10 gap-[3px]">
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, 'HIDE')}
                  className="h-11 rounded-lg bg-slate-200 text-slate-700 font-black text-[9px] active:bg-slate-300 touch-manipulation"
                  title="Hide Keyboard"
                >
                  HIDE
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, '&')}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-sm active:bg-blue-100 touch-manipulation"
                >
                  &amp;
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, '.')}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
                >
                  .
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, '/')}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-sm active:bg-blue-100 touch-manipulation"
                >
                  /
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, 'SPACE')}
                  className="col-span-4 h-11 rounded-lg bg-white border border-slate-200 text-slate-700 font-extrabold text-xs active:bg-blue-100 touch-manipulation"
                >
                  SPACE
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => pressSearch(e, 'ENTER')}
                  className={`col-span-2 h-11 rounded-lg font-black text-xs flex items-center justify-center gap-0.5 touch-manipulation ${
                    goEnabled
                      ? 'bg-emerald-600 active:bg-emerald-700 text-white'
                      : 'bg-slate-300 text-slate-600'
                  }`}
                >
                  <CornerDownLeft className="w-3.5 h-3.5" />
                  <span>GO</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>,
      document.body
    );
  }
);
