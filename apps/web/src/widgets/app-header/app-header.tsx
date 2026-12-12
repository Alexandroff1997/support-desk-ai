import type { Theme } from '../../features/appearance/model/theme-cookie';
import { AppearanceControls } from '../../features/appearance/ui/appearance-controls';
import { AppBrand } from '../../shared/ui/app-brand';

export function AppHeader({ theme }: { theme: Theme }) {
  return (
    <header className="app-header border-b border-border bg-panel pt-[env(safe-area-inset-top)]">
      <div className="content-container flex min-h-16 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1">
        <AppBrand />
        <AppearanceControls initialTheme={theme} />
      </div>
    </header>
  );
}
