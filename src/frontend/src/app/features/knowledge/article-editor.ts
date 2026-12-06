import { CustomSelect } from '../../shared/ui/custom-select';
import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { I18n, Translate } from '../../core/i18n/i18n';
import type { ArticleForm, ArticleImage } from './knowledge.service';
import {
  articleDocument,
  articleHtml,
  sanitizeArticleHtml,
  validArticleLink,
} from './article-html';

interface ArticleTool {
  label: string;
  icon: string;
  apply: (chain: ChainedCommands) => ChainedCommands;
  active?: (editor: Editor) => boolean;
}

const imageLimit = 3;
const bodyLimit = 12000;

@Component({
  selector: 'app-article-editor',
  imports: [CustomSelect, Translate],
  templateUrl: './article-editor.html',
  styleUrl: './article-editor.css',
  encapsulation: ViewEncapsulation.None,
})
export class ArticleEditor implements AfterViewInit {
  readonly draft = input.required<Pick<ArticleForm, 'body' | 'images'>>();
  readonly label = input('knowledge_body');
  readonly compact = input(false);
  readonly allowImages = input(true);
  readonly contentLimit = input(bodyLimit);
  readonly contentChange = output<string>();
  readonly emojis = ['😀', '🔧', '📶', '✅', '⚠️', '💡'];
  readonly emojiOpen = signal(false);
  readonly adding = signal(false);
  readonly ready = signal(false);
  readonly error = signal('');
  readonly linkOpen = signal(false);
  readonly linkInput = signal('');
  readonly activeImages = signal<ArticleImage[]>([]);
  readonly previewBody = signal('');

  private readonly mount = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly destroy = inject(DestroyRef);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly i18n = inject(I18n);
  private readonly version = signal(0);
  private readonly availableImages = new Map<string, ArticleImage>();
  private editor?: Editor;

  readonly tools: ArticleTool[][] = [
    [
      { label: 'article_undo', icon: 'bi-arrow-counterclockwise', apply: (c) => c.undo() },
      { label: 'article_redo', icon: 'bi-arrow-clockwise', apply: (c) => c.redo() },
    ],
    [
      {
        label: 'article_bold',
        icon: 'bi-type-bold',
        apply: (c) => c.toggleBold(),
        active: (e) => e.isActive('bold'),
      },
      {
        label: 'article_italic',
        icon: 'bi-type-italic',
        apply: (c) => c.toggleItalic(),
        active: (e) => e.isActive('italic'),
      },
      {
        label: 'article_underline',
        icon: 'bi-type-underline',
        apply: (c) => c.toggleUnderline(),
        active: (e) => e.isActive('underline'),
      },
      {
        label: 'article_strike',
        icon: 'bi-type-strikethrough',
        apply: (c) => c.toggleStrike(),
        active: (e) => e.isActive('strike'),
      },
      {
        label: 'article_code',
        icon: 'bi-code',
        apply: (c) => c.toggleCode(),
        active: (e) => e.isActive('code'),
      },
    ],
    [
      {
        label: 'article_list',
        icon: 'bi-list-ul',
        apply: (c) => c.toggleBulletList(),
        active: (e) => e.isActive('bulletList'),
      },
      {
        label: 'article_ordered_list',
        icon: 'bi-list-ol',
        apply: (c) => c.toggleOrderedList(),
        active: (e) => e.isActive('orderedList'),
      },
      {
        label: 'article_quote',
        icon: 'bi-quote',
        apply: (c) => c.toggleBlockquote(),
        active: (e) => e.isActive('blockquote'),
      },
      {
        label: 'article_code_block',
        icon: 'bi-code-square',
        apply: (c) => c.toggleCodeBlock(),
        active: (e) => e.isActive('codeBlock'),
      },
      { label: 'article_rule', icon: 'bi-hr', apply: (c) => c.setHorizontalRule() },
    ],
    [
      {
        label: 'article_align_left',
        icon: 'bi-text-left',
        apply: (c) => c.setTextAlign('left'),
        active: (e) => e.isActive({ textAlign: 'left' }),
      },
      {
        label: 'article_align_center',
        icon: 'bi-text-center',
        apply: (c) => c.setTextAlign('center'),
        active: (e) => e.isActive({ textAlign: 'center' }),
      },
      {
        label: 'article_align_right',
        icon: 'bi-text-right',
        apply: (c) => c.setTextAlign('right'),
        active: (e) => e.isActive({ textAlign: 'right' }),
      },
      {
        label: 'article_clear_format',
        icon: 'bi-eraser',
        apply: (c) => c.unsetAllMarks().clearNodes().unsetTextAlign(),
      },
    ],
  ];

  async ngAfterViewInit() {
    this.destroy.onDestroy(() => this.editor?.destroy());
    try {
      const { buildArticleEditor } = await import('./article-editor-engine');
      if (this.destroy.destroyed) return;
      const draft = this.draft();
      for (const image of draft.images) this.availableImages.set(image.src, image);
      this.activeImages.set(draft.images);
      this.previewBody.set(draft.body);
      this.editor = buildArticleEditor({
        element: this.mount().nativeElement,
        content: articleHtml(draft.body, draft.images, this.sanitizer),
        editorProps: {
          attributes: {
            class: 'article-doc article-editable',
            'aria-label': this.i18n.text(this.label()),
            'aria-multiline': 'true',
          },
          transformPastedHTML: (html) => sanitizeArticleHtml(html, [], this.sanitizer),
        },
        onTransaction: () => this.version.update((version) => version + 1),
        onUpdate: ({ editor }) => this.sync(editor),
      });
      this.ready.set(true);
    } catch {
      this.error.set('article_editor_error');
    }
  }

  private sync(editor: Editor) {
    const content = articleDocument(editor.getHTML(), this.availableImages);
    Object.assign(this.draft(), content);
    this.previewBody.set(content.body);
    this.contentChange.emit(content.body);
    this.activeImages.set(content.images);
    this.error.set(content.body.length > this.contentLimit() ? 'article_text_limit' : '');
  }

  addEmoji(symbol: string) {
    this.editor?.chain().focus().insertContent({ type: 'text', text: symbol }).run();
    this.emojiOpen.set(false);
  }

  visibleTools(group: ArticleTool[]) {
    return this.compact()
      ? group.filter((tool) =>
          ['article_bold', 'article_italic', 'article_list', 'article_ordered_list'].includes(
            tool.label,
          ),
        )
      : group;
  }

  run(tool: ArticleTool) {
    const editor = this.editor;
    if (editor) tool.apply(editor.chain().focus()).run();
  }

  pressed(tool: ArticleTool) {
    this.version();
    return this.editor && tool.active ? tool.active(this.editor) : null;
  }

  block() {
    this.version();
    const level = this.editor?.getAttributes('heading')['level'];
    return level ? String(level) : 'paragraph';
  }

  setBlock(value: string) {
    const commands = this.editor?.chain().focus();
    if (!commands) return;
    if (value === 'paragraph') commands.setParagraph().run();
    else if (value === '2' || value === '3' || value === '4') {
      commands.setHeading({ level: Number(value) as 2 | 3 | 4 }).run();
    }
  }

  openLink() {
    this.error.set('');
    this.linkInput.set(this.editor?.getAttributes('link')['href'] ?? '');
    this.linkOpen.set(true);
  }

  saveLink() {
    const link = this.linkInput().trim();
    if (!validArticleLink(link)) {
      this.error.set('article_invalid_link');
      return;
    }
    const editor = this.editor;
    if (!editor) return;
    const commands = editor.chain().focus().extendMarkRange('link').setLink({ href: link });
    if (editor.state.selection.empty && !editor.isActive('link'))
      commands.insertContent({ type: 'text', text: link });
    commands.run();
    this.error.set('');
    this.linkOpen.set(false);
  }

  removeLink() {
    this.editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    this.linkOpen.set(false);
  }

  async addImages(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    const editor = this.editor;
    if (!editor || !files.length || this.adding()) return;
    if (
      this.activeImages().length + files.length > imageLimit ||
      files.some(
        (file) =>
          !file.size || file.size > 350 * 1024 || !/^image\/(png|jpeg|gif|webp)$/.test(file.type),
      )
    ) {
      this.error.set('article_image_limit');
      return;
    }
    this.error.set('');
    this.adding.set(true);
    try {
      const images = await Promise.all(
        files.map(async (file) => ({
          src: await this.readImage(file),
          alt: file.name.slice(0, 180),
        })),
      );
      if (this.destroy.destroyed) return;
      for (const { src } of images) {
        if (!this.availableImages.has(src))
          this.availableImages.set(src, { id: crypto.randomUUID(), src });
      }
      editor
        .chain()
        .focus()
        .insertContent(images.map((attrs) => ({ type: 'image', attrs })))
        .run();
    } catch {
      this.error.set('article_image_limit');
    } finally {
      this.adding.set(false);
    }
  }

  private readImage(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  removeImage(src: string) {
    const editor = this.editor;
    if (!editor) return;
    const positions: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'image' && node.attrs['src'] === src) positions.push(pos);
    });
    const transaction = editor.state.tr;
    for (const pos of positions.reverse()) transaction.delete(pos, pos + 1);
    if (transaction.docChanged) editor.view.dispatch(transaction);
  }
}
