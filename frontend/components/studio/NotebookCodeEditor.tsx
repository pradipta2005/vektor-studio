"use client";

import React, { useEffect, useMemo, useRef } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { python } from "@codemirror/lang-python";
import { sql } from "@codemirror/lang-sql";
import { oneDark } from "@codemirror/theme-one-dark";
import { Prec } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { useTheme } from "next-themes";

interface NotebookCodeEditorProps {
  value: string;
  language: "python" | "sql";
  onChange: (next: string) => void;
  onShiftEnter: () => void;
  registerFocus?: (focusFn: (() => void) | null) => void;
}

export function NotebookCodeEditor({
  value,
  language,
  onChange,
  onShiftEnter,
  registerFocus,
}: NotebookCodeEditorProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const cmRef = useRef<ReactCodeMirrorRef>(null);
  const shiftEnterRef = useRef(onShiftEnter);

  useEffect(() => {
    shiftEnterRef.current = onShiftEnter;
  }, [onShiftEnter]);

  useEffect(() => {
    if (!registerFocus) return;
    registerFocus(() => {
      cmRef.current?.view?.focus();
    });
    return () => registerFocus(null);
  }, [registerFocus]);

  const extensions = useMemo(() => {
    const langExt = language === "sql" ? sql() : python();
    const shiftEnterExt = Prec.highest(
      keymap.of([
        {
          key: "Shift-Enter",
          run: () => {
            shiftEnterRef.current();
            return true;
          },
        },
      ])
    );

    const baseThemeExt = EditorView.theme(
      {
        "&": {
          fontSize: "12.5px",
          fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace",
          backgroundColor: isDark ? "#06080F" : "#FFFFFF",
          color: isDark ? "#E2E8F0" : "#0F172A",
        },
        ".cm-content": {
          padding: "10px 0",
          caretColor: isDark ? "#38BDF8" : "#0284C7",
        },
        ".cm-gutters": {
          backgroundColor: isDark ? "#080C17" : "#F8FAFC",
          color: isDark ? "#475569" : "#94A3B8",
          borderRight: isDark
            ? "1px solid rgba(255, 255, 255, 0.06)"
            : "1px solid rgba(15, 23, 42, 0.08)",
        },
        ".cm-activeLine": {
          backgroundColor: isDark
            ? "rgba(56, 189, 248, 0.05)"
            : "rgba(2, 132, 199, 0.04)",
        },
        ".cm-activeLineGutter": {
          backgroundColor: isDark
            ? "rgba(56, 189, 248, 0.08)"
            : "rgba(2, 132, 199, 0.06)",
        },
        "&.cm-focused": {
          outline: "none",
        },
      },
      { dark: isDark }
    );

    return [langExt, shiftEnterExt, baseThemeExt, EditorView.lineWrapping];
  }, [language, isDark]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white focus-within:border-[var(--accent-primary)] dark:border-white/[0.08] dark:bg-[#06080F]">
      <CodeMirror
        ref={cmRef}
        value={value}
        onChange={onChange}
        theme={isDark ? oneDark : "light"}
        extensions={extensions}
        minHeight="76px"
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          highlightActiveLine: true,
          highlightActiveLineGutter: true,
          indentOnInput: true,
          bracketMatching: true,
          closeBrackets: true,
          autocompletion: true,
        }}
      />
    </div>
  );
}
