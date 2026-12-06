const normalize = (text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[,.;:!?]/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");

export function wordOrder(q) {
  if (
    q.subject !== "英語" ||
    q.answer_format !== "short" ||
    q.choices?.length ||
    !q.prompt.startsWith("【並べ替え】")
  )
    return null;
  const bank = /^語句（すべて使用）[:：][ \t]*(.+)$/mu.exec(q.prompt)?.[1];
  if (!bank) return null;
  const words = bank.split(/\s+\/\s+/u).map((word) => word.trim());
  const key = normalize(q.answer);
  const sorted = (text) => normalize(text).split(" ").sort().join(" ");
  if (
    words.length < 2 ||
    words.some((word) => !normalize(word)) ||
    sorted(words.join(" ")) !== sorted(key)
  )
    return null;
  return { words, matches: (value) => normalize(value) === key };
}

export function wordOrderFields(words, esc) {
  return `<fieldset class="word-order">
    <legend>語句を並べ替える</legend>
    <p class="meta" id="word-order-help">語句を順にタップし、並べた語句をタップすると戻せます。画面での回答は語順を採点します。</p>
    <div class="word-tiles" role="group" aria-label="選べる語句" aria-describedby="word-order-help">${words.map((word, index) => `<button type="button" data-word-index="${index}">${esc(word)}</button>`).join("")}</div>
    <div class="word-tiles ordered-words" role="group" aria-label="並べた語句"></div>
    <div class="actions"><span class="meta" role="status">0 / ${words.length}語句</span><button type="button" data-word-reset disabled>やり直す</button></div>
    <input type="hidden" name="word_order">
    <input type="hidden" name="response">
  </fieldset>`;
}

function selectedIndices(group, size) {
  const value = group.querySelector('[name="word_order"]').value;
  const indices = value ? value.split(",").map(Number) : [];
  return indices.length === new Set(indices).size &&
    indices.every((i) => Number.isInteger(i) && i >= 0 && i < size)
    ? indices
    : [];
}

function typedOrder(response, bank) {
  // Drafts saved before the word buttons were added have only a typed response.
  let remaining = normalize(response);
  const order = [];
  while (remaining) {
    const index = bank.findIndex((button, i) => {
      const word = normalize(button.textContent);
      return (
        !order.includes(i) &&
        (remaining === word || remaining.startsWith(word + " "))
      );
    });
    if (index < 0) break;
    order.push(index);
    remaining = remaining
      .slice(normalize(bank[index].textContent).length)
      .trim();
  }
  return order;
}

function updateWordOrder(group, bank, order) {
  const selected = new Set(order);
  for (const [i, button] of bank.entries()) button.disabled = selected.has(i);
  const chosen = group.querySelector(".ordered-words");
  chosen.replaceChildren(
    ...order.map((i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.wordRemove = String(i);
      button.textContent = bank[i].textContent;
      button.setAttribute("aria-label", `${button.textContent} を戻す`);
      return button;
    }),
  );
  group.querySelector('[name="word_order"]').value = order.join(",");
  group.querySelector('[name="response"]').value = order
    .map((i) => bank[i].textContent)
    .join(" ");
  group.querySelector('[role="status"]').textContent =
    `${order.length} / ${bank.length}語句`;
  group.querySelector("[data-word-reset]").disabled = !order.length;
  group.form.querySelector('button[type="submit"]').disabled =
    order.length !== bank.length;
}

export function restoreWordOrder(form) {
  const group = form.querySelector(".word-order");
  if (!group) return;
  const bank = [...group.querySelectorAll("[data-word-index]")];
  const order = selectedIndices(group, bank.length);
  updateWordOrder(
    group,
    bank,
    order.length
      ? order
      : typedOrder(group.querySelector('[name="response"]').value, bank),
  );
}

export function changeWordOrder(button) {
  const group = button.closest(".word-order");
  const bank = [...group.querySelectorAll("[data-word-index]")];
  const order = selectedIndices(group, bank.length);
  if (button.hasAttribute("data-word-index")) {
    order.push(Number(button.dataset.wordIndex));
    updateWordOrder(group, bank, order);
    (
      bank.find((word) => !word.disabled) ??
      group.form.querySelector('button[type="submit"]')
    ).focus({ preventScroll: true });
  } else if (button.hasAttribute("data-word-remove")) {
    const index = Number(button.dataset.wordRemove);
    updateWordOrder(
      group,
      bank,
      order.filter((i) => i !== index),
    );
    bank[index].focus({ preventScroll: true });
  } else {
    updateWordOrder(group, bank, []);
    bank[0].focus({ preventScroll: true });
  }
}
