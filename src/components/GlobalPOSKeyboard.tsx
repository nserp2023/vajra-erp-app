import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, Keyboard } from 'lucide-react';
import { playKeySound } from '../lib/keySound';

const NUM_ROW = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const ROW1 = ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'];
const ROW2 = ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'];
const ROW3 = ['Z', 'X', 'C', 'V', 'B', 'N', 'M'];

type EditableEl = HTMLInputElement | HTMLTextAreaElement;

function microTick() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(6);
    }
  } catch {
    // ignore
  }
}

function isEditableInput(el: EventTarget | null): el is EditableEl {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('[data-pos-dock="true"]')) return false;
  if (el.closest('[data-billing-custom-kb="true"]')) return false;
  if (el.hasAttribute('readonly') || el.hasAttribute('disabled')) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') {
    const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
    return ['text', 'search', 'email', 'password', 'number', 'tel', 'url'].includes(type);
  }
  return false;
}

function isNumericInput(el: EditableEl): boolean {
  if (el.tagName === 'TEXTAREA') return false;
  const input = el as HTMLInputElement;
  const type = (input.type || 'text').toLowerCase();
  if (type === 'number' || type === 'tel') return true;
  const origMode = (input.dataset.origInputmode || '').toLowerCase();
  return origMode === 'decimal' || origMode === 'numeric' || origMode === 'tel';
}

function setNativeReactValue(el: EditableEl, nextValue: string) {
  const proto =
    el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) {
    desc.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertCharAtCursor(el: EditableEl, char: string) {
  const current = el.value || '';
  const type = el.tagName === 'INPUT' ? ((el as HTMLInputElement).type || 'text').toLowerCase() : 'textarea';
  if (type === 'number') {
    if (char === '.' && current.includes('.')) return;
    setNativeReactValue(el, current + char);
    return;
  }
  let start = current.length;
  let end = current.length;
  try {
    if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      start = el.selectionStart;
      end = el.selectionEnd;
    }
  } catch {
    // some input types don't support selectionStart
  }
  const next = current.slice(0, start) + char + current.slice(end);
  setNativeReactValue(el, next);
  try {
    const pos = start + char.length;
    el.setSelectionRange(pos, pos);
  } catch {
    // ignore
  }
}

function backspaceAtCursor(el: EditableEl) {
  const current = el.value || '';
  if (!current) return;
  const type = el.tagName === 'INPUT' ? ((el as HTMLInputElement).type || 'text').toLowerCase() : 'textarea';
  if (type === 'number') {
    setNativeReactValue(el, current.slice(0, -1));
    return;
  }
  let start = current.length;
  let end = current.length;
  try {
    if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      start = el.selectionStart;
      end = el.selectionEnd;
    }
  } catch {
    // ignore
  }
  if (start !== end) {
    const next = current.slice(0, start) + current.slice(end);
    setNativeReactValue(el, next);
    try {
      el.setSelectionRange(start, start);
    } catch {
      // ignore
    }
  } else if (start > 0) {
    const next = current.slice(0, start - 1) + current.slice(end);
    setNativeReactValue(el, next);
    try {
      el.setSelectionRange(start - 1, start - 1);
    } catch {
      // ignore
    }
  }
}

/**
 * Global App-Wide Built-in Touch Keyboard (Login, Billing native fields, Cash, Returns, CRM, Reports, More, etc.)
 * Automatically suppresses the OS keyboard (`inputMode="none"`) and pops up the fast VAJRA Touch Keyboard
 * with dot (.), shift (a/A), numpad auto-switch, hold-to-repeat Backspace, and optional 1-tap SYS KB fallback.
 */
export const GlobalPOSKeyboard: React.FC = () => {
  const activeElRef = useRef<EditableEl | null>(null);
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<'qwerty' | 'numpad'>('qwerty');
  const [upper, setUpper] = useState(true);
  const [sysKbActive, setSysKbActive] = useState(false);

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

  useEffect(() => stopRepeat, [stopRepeat, visible, mode]);

  // Add bottom spacer padding on body while keyboard is open so bottom-most inputs remain scrollable above it
  useEffect(() => {
    if (visible) {
      document.body.style.paddingBottom = '260px';
    } else {
      document.body.style.paddingBottom = '';
    }
    return () => {
      document.body.style.paddingBottom = '';
    };
  }, [visible]);

  const hideKeyboard = useCallback(() => {
    stopRepeat();
    const el = activeElRef.current;
    activeElRef.current = null;
    setVisible(false);
    setSysKbActive(false);
    if (el) {
      try {
        el.blur();
      } catch {
        // ignore
      }
    }
  }, [stopRepeat]);

  useEffect(() => {
    // On pointerdown BEFORE focus fires, set inputMode="none" so Android/iOS OS keyboard NEVER flashes open!
    const onPointerDownCapture = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-pos-dock="true"]')) return;

      if (isEditableInput(target)) {
        if (!target.dataset.origInputmode) {
          target.dataset.origInputmode = target.getAttribute('inputmode') || 'text';
        }
        if (!sysKbActive) {
          target.setAttribute('inputmode', 'none');
        }
      } else if (visible) {
        // Tapped outside any input & outside keyboard dock -> close built-in keyboard cleanly
        const isButton = Boolean(target.closest('button, a, select, label'));
        if (!isButton) {
          hideKeyboard();
        }
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (!isEditableInput(target)) {
        return;
      }
      if (!target.dataset.origInputmode) {
        target.dataset.origInputmode = target.getAttribute('inputmode') || 'text';
      }
      if (sysKbActive && activeElRef.current === target) {
        return;
      }
      setSysKbActive(false);
      target.setAttribute('inputmode', 'none');
      activeElRef.current = target;

      const numeric = isNumericInput(target);
      setMode(numeric ? 'numpad' : 'qwerty');

      // Default lowercase for password/email, uppercase for names/search/codes
      const inputType = target.tagName === 'INPUT' ? ((target as HTMLInputElement).type || 'text').toLowerCase() : 'text';
      const isPwdOrEmail =
        inputType === 'password' ||
        inputType === 'email' ||
        (target.getAttribute('autocomplete') || '').includes('password');
      setUpper(!isPwdOrEmail);
      setVisible(true);

      // Keep focused input smoothly visible above the keyboard
      window.setTimeout(() => {
        try {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          // ignore
        }
      }, 60);
    };

    const onFocusOut = () => {
      window.setTimeout(() => {
        const cur = document.activeElement;
        if (!cur || (!isEditableInput(cur) && !cur.closest?.('[data-pos-dock="true"]'))) {
          activeElRef.current = null;
          setVisible(false);
          setSysKbActive(false);
        }
      }, 80);
    };

    document.addEventListener('pointerdown', onPointerDownCapture, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDownCapture, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
    };
  }, [hideKeyboard, sysKbActive, visible]);

  const handleKey = (e: React.PointerEvent, key: string) => {
    e.preventDefault();
    const el = activeElRef.current;
    if (!el) return;
    microTick();

    if (key === 'HIDE') {
      playKeySound('back');
      hideKeyboard();
      return;
    }
    if (key === 'SHIFT') {
      playKeySound('tap');
      setUpper((u) => !u);
      return;
    }
    if (key === 'SYS') {
      playKeySound('tap');
      setSysKbActive(true);
      setVisible(false);
      const orig = el.dataset.origInputmode || 'text';
      el.setAttribute('inputmode', orig);
      el.blur();
      window.setTimeout(() => el.focus(), 40);
      return;
    }
    if (key === 'CLEAR') {
      playKeySound('back');
      setNativeReactValue(el, '');
      return;
    }
    if (key === 'SPACE') {
      playKeySound('key');
      insertCharAtCursor(el, ' ');
      return;
    }
    if (key === 'ENTER') {
      playKeySound('enter');
      if (el.tagName === 'TEXTAREA') {
        insertCharAtCursor(el, '\n');
        return;
      }
      const form = el.closest('form');
      if (form) {
        const inputs = Array.from(form.querySelectorAll('input, textarea')).filter(
          (node) => isEditableInput(node) && (node as HTMLElement).offsetParent !== null
        ) as EditableEl[];
        const idx = inputs.indexOf(el);
        if (idx >= 0 && idx < inputs.length - 1) {
          const nextEl = inputs[idx + 1];
          nextEl.focus();
          return;
        }
        hideKeyboard();
        try {
          if (typeof form.requestSubmit === 'function') {
            form.requestSubmit();
          } else {
            form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          }
        } catch {
          // ignore
        }
        return;
      }
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      hideKeyboard();
      return;
    }

    playKeySound('key');
    const char = /^[A-Z]$/.test(key) ? (upper ? key : key.toLowerCase()) : key;
    insertCharAtCursor(el, char);
  };

  const startBack = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = activeElRef.current;
    if (!el) return;
    microTick();
    playKeySound('back');
    backspaceAtCursor(el);
    stopRepeat();
    repeatTimerRef.current = window.setTimeout(() => {
      repeatIntervalRef.current = window.setInterval(() => {
        if (activeElRef.current) backspaceAtCursor(activeElRef.current);
      }, 55);
    }, 340);
  };

  if (!visible || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-pos-dock="true"
      className="fixed inset-x-0 bottom-0 z-60 bg-slate-100 border-t-2 border-slate-300 shadow-[0_-10px_28px_rgba(15,23,42,0.25)] safe-bottom select-none"
    >
      <div className="max-w-lg mx-auto px-1 pt-1.5 pb-1.5">
        {mode === 'numpad' ? (
          <div className="grid grid-cols-4 gap-1.5 px-0.5">
            {['1', '2', '3'].map((k) => (
              <button
                key={k}
                type="button"
                onPointerDown={(e) => handleKey(e, k)}
                className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onPointerDown={startBack}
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
                onPointerDown={(e) => handleKey(e, k)}
                className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onPointerDown={(e) => handleKey(e, 'CLEAR')}
              className="h-12 rounded-xl bg-rose-100 text-rose-700 font-extrabold text-xs active:bg-rose-200 touch-manipulation"
            >
              CLR
            </button>

            {['7', '8', '9'].map((k) => (
              <button
                key={k}
                type="button"
                onPointerDown={(e) => handleKey(e, k)}
                className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onPointerDown={(e) => handleKey(e, 'ENTER')}
              className="row-span-2 rounded-xl bg-emerald-600 active:bg-emerald-700 text-white font-black text-xs flex flex-col items-center justify-center gap-0.5 touch-manipulation"
            >
              <CornerDownLeft className="w-5 h-5" />
              <span className="text-[11px] leading-tight">DONE</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => handleKey(e, '.')}
              className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-xl active:bg-blue-100 touch-manipulation"
            >
              .
            </button>
            <button
              type="button"
              onPointerDown={(e) => handleKey(e, '0')}
              className="h-12 rounded-xl bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
            >
              0
            </button>
            <button
              type="button"
              onPointerDown={(e) => handleKey(e, 'HIDE')}
              className="h-12 rounded-xl bg-slate-200 text-slate-700 font-extrabold text-xs active:bg-slate-300 touch-manipulation"
            >
              HIDE
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-10 gap-[3px]">
              {NUM_ROW.map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => handleKey(e, k)}
                  className="h-10 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-sm active:bg-blue-100 touch-manipulation"
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-10 gap-[3px]">
              {ROW1.map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => handleKey(e, k)}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                >
                  {upper ? k : k.toLowerCase()}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-9 gap-[3px]">
              {ROW2.map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => handleKey(e, k)}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                >
                  {upper ? k : k.toLowerCase()}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-10 gap-[3px]">
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, 'SHIFT')}
                className={`h-11 rounded-lg font-black text-xs touch-manipulation ${
                  upper ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-800'
                }`}
                title="Toggle Uppercase / Lowercase"
              >
                {upper ? 'ABC' : 'abc'}
              </button>
              {ROW3.map((k) => (
                <button
                  key={k}
                  type="button"
                  onPointerDown={(e) => handleKey(e, k)}
                  className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-extrabold text-[15px] active:bg-blue-100 touch-manipulation"
                >
                  {upper ? k : k.toLowerCase()}
                </button>
              ))}
              <button
                type="button"
                onPointerDown={startBack}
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
                onPointerDown={(e) => handleKey(e, 'HIDE')}
                className="h-11 rounded-lg bg-slate-200 text-slate-700 font-black text-[9px] active:bg-slate-300 touch-manipulation"
                title="Hide Keyboard"
              >
                HIDE
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, '@')}
                className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-sm active:bg-blue-100 touch-manipulation"
              >
                @
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, '.')}
                className="h-11 rounded-lg bg-white border border-slate-200 text-slate-900 font-black text-lg active:bg-blue-100 touch-manipulation"
              >
                .
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, 'SPACE')}
                className="col-span-3 h-11 rounded-lg bg-white border border-slate-200 text-slate-700 font-extrabold text-xs active:bg-blue-100 touch-manipulation"
              >
                SPACE
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, 'CLEAR')}
                className="h-11 rounded-lg bg-rose-100 text-rose-700 font-black text-[9px] active:bg-rose-200 touch-manipulation"
              >
                CLR
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, 'SYS')}
                className="h-11 rounded-lg bg-slate-200 text-slate-700 font-black text-[9px] flex items-center justify-center active:bg-slate-300 touch-manipulation"
                title="Switch to Phone Keyboard"
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => handleKey(e, 'ENTER')}
                className="col-span-2 h-11 rounded-lg bg-emerald-600 active:bg-emerald-700 text-white font-black text-xs flex items-center justify-center gap-0.5 touch-manipulation"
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
};
