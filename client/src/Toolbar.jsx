import { useEditorState } from '@tiptap/react';

const BUTTONS = [
  { label: 'B', title: 'Bold (Ctrl+B)', mark: 'bold', run: (c) => c.toggleBold() },
  { label: 'I', title: 'Italic (Ctrl+I)', mark: 'italic', run: (c) => c.toggleItalic() },
  { label: 'U', title: 'Underline (Ctrl+U)', mark: 'underline', run: (c) => c.toggleUnderline() },
  { label: '• List', title: 'Bulleted list', mark: 'bulletList', run: (c) => c.toggleBulletList() },
  { label: '1. List', title: 'Numbered list', mark: 'orderedList', run: (c) => c.toggleOrderedList() },
];

export default function Toolbar({ editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      active: BUTTONS.map((b) => editor.isActive(b.mark)),
      heading: [1, 2, 3].find((level) => editor.isActive('heading', { level })) ?? 0,
      canUndo: editor.can().undo(),
      canRedo: editor.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      <select
        aria-label="Text style"
        value={state.heading}
        onChange={(e) => {
          const level = Number(e.target.value);
          if (level) chain().setHeading({ level }).run();
          else chain().setParagraph().run();
        }}
      >
        <option value={0}>Normal text</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      {BUTTONS.map((button, i) => (
        <button
          key={button.mark}
          title={button.title}
          aria-label={button.title}
          aria-pressed={state.active[i]}
          className={`tool-${button.mark}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => button.run(chain()).run()}
        >
          {button.label}
        </button>
      ))}
      <button onClick={() => chain().undo().run()} disabled={!state.canUndo}>Undo</button>
      <button onClick={() => chain().redo().run()} disabled={!state.canRedo}>Redo</button>
    </div>
  );
}
