import type { Theme } from '../model/theme-cookie';
import { ThemePicker } from './theme-picker';
import { SnowToggle } from '../../snow/ui/snow-toggle';

export function AppearanceControls({ initialTheme }: { initialTheme: Theme }) {
  return (
    <div className="appearance-controls" role="group" aria-label="Оформление">
      <ThemePicker initialTheme={initialTheme} />
      <SnowToggle />
    </div>
  );
}
