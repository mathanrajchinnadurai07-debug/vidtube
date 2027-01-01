import { VIDEO_CATEGORIES } from '@/lib/security/schemas';

export function CategoryPills({
  selected,
  onSelect,
}: {
  selected: string;
  onSelect: (category: string) => void;
}) {
  const options = ['', ...VIDEO_CATEGORIES];

  return (
    <div
      role="tablist"
      aria-label="Video categories"
      className="flex gap-2 overflow-x-auto pb-1"
    >
      {options.map((cat) => {
        const active = selected === cat;
        return (
          <button
            key={cat || 'all'}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(cat)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium capitalize transition-colors ${
              active
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
            }`}
          >
            {cat || 'All'}
          </button>
        );
      })}
    </div>
  );
}
