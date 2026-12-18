const categoryLabels = new Map([
  ['Orders', 'Заказы'],
  ['Account', 'Аккаунт'],
  ['Other', 'Другое'],
]);

export function categoryLabel(category: string): string {
  return categoryLabels.get(category) ?? category;
}
