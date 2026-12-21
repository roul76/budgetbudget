import { Category } from './Types';
import { ipcRenderer } from 'electron';
import memoizeOne from 'memoize-one';
import { createResource, Resource } from '../lib';

type SplitCategories = [Category[], Category[]];
export type CategoryResource = Resource<SplitCategories>;

/* Use single-pass push instead of O(n^2) array copying via concat() */
export const splitCurrencyCategories = memoizeOne(
  (currency: string, categories: Category[]): SplitCategories => {
    const regular: Category[] = [];
    const defaults: Category[] = [];

    for (let i = 0; i < categories.length; i++) {
      const category = categories[i];
      if (category.currency !== currency) {
        continue;
      }
      if (category.default) {
        defaults.push(category);
      } else {
        regular.push(category);
      }
    }

    return [regular, defaults];
  },
);

function fastValidateCategories(data: unknown): Category[] {
  if (!Array.isArray(data)) {
    throw new Error('Unexpectedly got non-array as categories');
  }

  for (let i = 0; i < data.length; i++) {
    const cat = data[i];
    if (
      typeof cat !== 'object' ||
      cat === null ||
      typeof cat.name !== 'string' ||
      typeof cat.currency !== 'string' ||
      typeof cat.default !== 'boolean' ||
      typeof cat.group !== 'boolean' ||
      typeof cat.icon !== 'string' ||
      typeof cat.indentation !== 'number' ||
      typeof cat.uuid !== 'string' ||
      typeof cat.budget !== 'object' ||
      cat.budget === null
    ) {
      throw new Error(`Invalid category shape at index ${i}`);
    }
  }

  return data as Category[];
}

export async function getCategories(): Promise<Category[]> {
  const probablyCategories: unknown = await ipcRenderer.invoke(
    'MM_EXPORT_CATEGORIES',
  );
  return fastValidateCategories(probablyCategories);
}

export default function getCategoryResource(): Resource<Category[]> {
  return createResource(() => getCategories());
}
