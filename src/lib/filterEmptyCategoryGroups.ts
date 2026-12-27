export default function filterEmptyCategoryGroups<
  C extends { group: boolean; indentation: number }
>(categories: C[]): C[] {
  return categories.filter((cat, index) => {
    if (!cat.group) {
      return true;
    }
    for (let i = index + 1; i < categories.length; i++) {
      const next = categories[i];
      if (next.indentation <= cat.indentation) {
        break;
      }
      if (!next.group) {
        return true;
      }
    }
    return false;
  });
}
