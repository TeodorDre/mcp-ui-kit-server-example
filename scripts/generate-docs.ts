/**
 * Скрипт генерации документации для Vue компонентов
 *
 * Использует vue-docgen-api для парсинга .vue файлов
 * и извлечения информации о props, events, slots.
 *
 * Запуск: npm run generate
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as url from 'node:url';

import { glob } from 'glob';
import { type ComponentDoc, type DocGenOptions, parse } from 'vue-docgen-api';

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(PROJECT_ROOT, 'data');

// ============================================================================
// Конфигурация — НАСТРОЙТЕ ПОД СВОЙ ПРОЕКТ
// ============================================================================

interface PackageConfig {
  name: string; // Имя пакета для группировки
  alias: string; // Алиас для импорта (например @my-company/ui)
  path: string; // Путь к пакету
  componentsGlob: string; // Glob паттерн для поиска компонентов
  iconsGlob?: string; // Glob паттерн для иконок (опционально)
}

/**
 * 👇 ИЗМЕНИТЕ ЭТУ КОНФИГУРАЦИЮ ПОД СВОЙ ПРОЕКТ
 *
 * Укажите путь к вашему UI-kit и паттерны для поиска компонентов.
 */
const PACKAGES_TO_DOCUMENT: PackageConfig[] = [
  {
    name: 'my-ui-kit',
    alias: '@my-company/ui-kit',
    path: path.resolve(PROJECT_ROOT, '../packages/ui-kit'), // 👈 путь к вашему UI-kit
    componentsGlob: 'src/components/**/*.vue',
    iconsGlob: 'src/components/icons/**/*.vue',
  },
  // Добавьте другие пакеты при необходимости:
  // {
  //   name: 'another-kit',
  //   alias: '@my-company/another-kit',
  //   path: path.resolve(PROJECT_ROOT, '../packages/another-kit'),
  //   componentsGlob: 'components/**/*.vue',
  // },
];

/**
 * Алиасы для резолва импортов внутри компонентов.
 * Нужны если ваши компоненты импортируют друг друга через алиасы.
 */
const PACKAGE_ALIASES: Record<string, string> = {
  '@my-company/ui-kit': path.resolve(PROJECT_ROOT, '../packages/ui-kit'),
  '@my-company/utils': path.resolve(PROJECT_ROOT, '../packages/utils'),
  // Добавьте ваши алиасы
};

// ============================================================================
// Типы
// ============================================================================

interface ExtendedComponentDoc extends ComponentDoc {
  package: string;
  packageAlias: string;
  relativePath: string;
  absolutePath: string;
  category: string;
  isIcon: boolean;
  generatedAt: string;
}

interface ComponentIndex {
  generatedAt: string;
  packages: {
    name: string;
    alias: string;
    componentsCount: number;
    iconsCount: number;
  }[];
  components: {
    name: string;
    package: string;
    category: string;
    isIcon: boolean;
    description: string;
    propsCount: number;
    eventsCount: number;
    slotsCount: number;
  }[];
}

// ============================================================================
// Утилиты
// ============================================================================

function getParseOptions(): DocGenOptions {
  return {
    alias: PACKAGE_ALIASES,
    validExtends: (fullFilePath: string) => {
      return !fullFilePath.includes('node_modules');
    },
  };
}

function getCategoryFromPath(filePath: string): string {
  const parts = filePath.split(path.sep);
  const componentsIndex = parts.findIndex((p) => p === 'components');
  if (componentsIndex !== -1 && parts[componentsIndex + 1]) {
    return parts[componentsIndex + 1];
  }
  return 'other';
}

function isIconComponent(filePath: string): boolean {
  return filePath.includes('/icons/') || filePath.includes('\\icons\\');
}

async function parseComponent(
  absolutePath: string,
  packageConfig: PackageConfig
): Promise<ExtendedComponentDoc | null> {
  try {
    const componentDoc = await parse(absolutePath, getParseOptions());
    const relativePath = path.relative(packageConfig.path, absolutePath);

    return {
      ...componentDoc,
      package: packageConfig.name,
      packageAlias: packageConfig.alias,
      relativePath,
      absolutePath,
      category: getCategoryFromPath(relativePath),
      isIcon: isIconComponent(absolutePath),
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error(`❌ Ошибка парсинга ${absolutePath}:`, error);
    return null;
  }
}

function saveComponentDoc(doc: ExtendedComponentDoc): void {
  const packageDir = path.join(DATA_DIR, doc.package);
  fs.mkdirSync(packageDir, { recursive: true });

  const fileName = `${doc.displayName || doc.exportName || 'Unknown'}.json`;
  const filePath = path.join(packageDir, fileName);

  fs.writeFileSync(filePath, JSON.stringify(doc, null, 2), 'utf-8');
}

function saveIndex(index: ComponentIndex): void {
  const filePath = path.join(DATA_DIR, 'index.json');
  fs.writeFileSync(filePath, JSON.stringify(index, null, 2), 'utf-8');
}

// ============================================================================
// Главная функция
// ============================================================================

async function generateDocs(): Promise<void> {
  console.log('🚀 Генерация документации Vue компонентов...\n');

  // Очищаем папку data
  if (fs.existsSync(DATA_DIR)) {
    fs.rmSync(DATA_DIR, { recursive: true });
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const index: ComponentIndex = {
    generatedAt: new Date().toISOString(),
    packages: [],
    components: [],
  };

  for (const packageConfig of PACKAGES_TO_DOCUMENT) {
    console.log(`📦 Пакет: ${packageConfig.alias}`);

    if (!fs.existsSync(packageConfig.path)) {
      console.error(`   ⚠️  Путь не найден: ${packageConfig.path}`);
      console.error(`   💡 Укажите правильный путь в PACKAGES_TO_DOCUMENT`);
      continue;
    }

    const componentsPattern = path.join(packageConfig.path, packageConfig.componentsGlob);
    const componentFiles = await glob(componentsPattern, { absolute: true });

    console.log(`   Найдено: ${componentFiles.length} файлов`);

    let componentsCount = 0;
    let iconsCount = 0;

    for (const filePath of componentFiles) {
      const doc = await parseComponent(filePath, packageConfig);

      if (doc) {
        saveComponentDoc(doc);

        if (doc.isIcon) {
          iconsCount++;
        } else {
          componentsCount++;
        }

        index.components.push({
          name: doc.displayName || doc.exportName || 'Unknown',
          package: packageConfig.name,
          category: doc.category,
          isIcon: doc.isIcon,
          description: doc.description || '',
          propsCount: doc.props?.length || 0,
          eventsCount: doc.events?.length || 0,
          slotsCount: doc.slots?.length || 0,
        });

        const icon = doc.isIcon ? '🎨' : '📄';
        console.log(`   ${icon} ${doc.displayName || doc.exportName}`);
      }
    }

    index.packages.push({
      name: packageConfig.name,
      alias: packageConfig.alias,
      componentsCount,
      iconsCount,
    });

    console.log(`   ✅ Компонентов: ${componentsCount}, Иконок: ${iconsCount}\n`);
  }

  saveIndex(index);

  console.log('═'.repeat(50));
  console.log('📊 Итого:');
  console.log(`   Компонентов: ${index.components.filter((c) => !c.isIcon).length}`);
  console.log(`   Иконок: ${index.components.filter((c) => c.isIcon).length}`);
  console.log('═'.repeat(50));
  console.log(`\n✅ Документация сохранена в: ${DATA_DIR}`);
}

generateDocs().catch((error) => {
  console.error('💥 Ошибка:', error);
  process.exit(1);
});

