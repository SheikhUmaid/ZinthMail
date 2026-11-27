import { forwardRef } from "react";

const TOOLS = [
  { cmd: "bold", label: "B", title: "Bold (Ctrl+B)", style: { fontWeight: 700 } },
  { cmd: "italic", label: "I", title: "Italic (Ctrl+I)", style: { fontStyle: "italic" } },
  { cmd: "underline", label: "U", title: "Underline (Ctrl+U)", style: { textDecoration: "underline" } },
  { sep: true },
  { cmd: "formatBlock", arg: "H2", label: "H", title: "Heading" },
  { cmd: "insertUnorderedList", label: "•", title: "Bullet list" },
  { cmd: "insertOrderedList", label: "1.", title: "Numbered list" },
  { cmd: "formatBlock", arg: "BLOCKQUOTE", label: "❝", title: "Quote" },
  { sep: true },
  { cmd: "createLink", label: "🔗", title: "Insert link" },
  { cmd: "removeFormat", label: "⌫", title: "Clear formatting" },
];

// Lightweight rich-text editor (contentEditable). The parent reads innerHTML via ref.
const Editor = forwardRef(function Editor({ onInput, onPaste, hidden }, ref) {
  function run(t) {
    ref.current?.focus();
    if (t.cmd === "createLink") {
      const url = window.prompt("Link URL", "https://");
      if (!url || url === "https://") return;
      document.execCommand("createLink", false, url);
    } else if (t.cmd === "removeFormat") {
      document.execCommand("removeFormat");
      document.execCommand("formatBlock", false, "P");
    } else {
      document.execCommand(t.cmd, false, t.arg);
    }
    onInput?.();
  }

  return (
    <div className="editor" style={hidden ? { display: "none" } : undefined}>
      <div className="toolbar" role="toolbar">
        {TOOLS.map((t, i) =>
          t.sep ? (
            <span key={i} className="tsep" />
          ) : (
            <button
              key={i}
              type="button"
              className="tbtn"
              title={t.title}
              style={t.style}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(t)}
            >
              {t.label}
            </button>
          )
        )}
      </div>
      <div
        ref={ref}
        className="editor-area"
        contentEditable
        suppressContentEditableWarning
        data-placeholder="Write your message…"
        onInput={onInput}
        onPaste={onPaste}
        spellCheck
      />
    </div>
  );
});

export default Editor;
