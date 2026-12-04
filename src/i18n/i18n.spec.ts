import { JsonI18nLoader, type I18nCatalog } from '@nestjs/i18n';
import { join } from 'node:path';

type Message = string | Record<string, string>;

/** Flattens a catalog to [key, message] pairs; plural forms count as one message. */
function messages(tree: I18nCatalog, prefix = ''): [string, Message][] {
  return Object.entries(tree).flatMap(([name, value]): [string, Message][] =>
    typeof value === 'string' || 'other' in value
      ? [[prefix + name, value as Message]]
      : messages(value, `${prefix}${name}.`),
  );
}

const placeholders = (message: Message) =>
  [...new Set(JSON.stringify(message).match(/\{\w+\}/g))].sort();

const loader = new JsonI18nLoader({ path: join(import.meta.dirname) });
const catalogs = await loader.load();
const english = new Map(messages(catalogs.en));

describe('translation catalogs', () => {
  it.each(Object.keys(catalogs))('the %s catalog matches English', (lang) => {
    expect([...new Map(messages(catalogs[lang])).keys()]).toEqual([
      ...english.keys(),
    ]);
  });

  it.each(Object.keys(catalogs))(
    'the %s catalog keeps the English placeholders',
    (lang) => {
      const translated = new Map(messages(catalogs[lang]));

      for (const [key, message] of english) {
        expect(placeholders(translated.get(key)!)).toEqual(
          placeholders(message),
        );
      }
    },
  );
});
