/** 画面部品の小さな道具 */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

/** 画面下に短く出すお知らせ。action を渡すとボタン付きになる */
export function createToast(): { node: HTMLElement; show: (msg: string, action?: { label: string; run: () => void }) => void } {
  const node = el('div', { className: 'toast', role: 'status' });
  let timer = 0;
  return {
    node,
    show(msg, action) {
      node.replaceChildren(el('span', { textContent: msg }));
      if (action) {
        node.append(el('button', { type: 'button', className: 'toast-action', textContent: action.label, onclick: () => { node.classList.remove('show'); action.run(); } }));
      }
      node.classList.toggle('has-action', !!action);
      node.classList.add('show');
      clearTimeout(timer);
      timer = window.setTimeout(() => node.classList.remove('show'), action ? 8000 : 2600);
    },
  };
}
