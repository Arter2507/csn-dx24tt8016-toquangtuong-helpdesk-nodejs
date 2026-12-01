import { Editor, type EditorOptions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import TextAlign from '@tiptap/extension-text-align';
import { validArticleLink } from './article-html';

const alignments = ['left', 'center', 'right'];

const ArticleAlignment = TextAlign.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (element) =>
              alignments.find((direction) =>
                element.classList.contains('article-align-' + direction),
              ) ?? null,
            renderHTML: ({ textAlign }) =>
              alignments.includes(textAlign) ? { class: 'article-align-' + textAlign } : {},
          },
        },
      },
    ];
  },
});

export function buildArticleEditor(options: Partial<EditorOptions>) {
  return new Editor({
    ...options,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          defaultProtocol: 'https',
          isAllowedUri: validArticleLink,
        },
      }),
      ArticleAlignment.configure({ types: ['heading', 'paragraph'], alignments }),
      Image.configure({
        allowBase64: true,
        resize: {
          enabled: true,
          directions: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
          minWidth: 40,
          minHeight: 40,
          alwaysPreserveAspectRatio: true,
        },
      }),
    ],
  });
}
