import { ArrowLeft, type LucideIcon } from 'lucide-react';
import { Button, Card } from './ui.js';

interface WorkspacePlaceholderProps {
  readonly title: string;
  readonly description: string;
  readonly icon: LucideIcon;
  readonly onBack: () => void;
}

export function WorkspacePlaceholder({
  title,
  description,
  icon: Icon,
  onBack,
}: WorkspacePlaceholderProps): React.JSX.Element {
  return (
    <main className="placeholder-page">
      <Card className="placeholder-card">
        <span className="placeholder-icon">
          <Icon aria-hidden="true" size={24} strokeWidth={1.7} />
        </span>
        <p className="eyebrow">Trace workspace</p>
        <h1>{title}</h1>
        <p className="placeholder-description">{description}</p>
        <Button onClick={onBack} variant="outline">
          <ArrowLeft aria-hidden="true" size={16} />
          Back to cases
        </Button>
      </Card>
    </main>
  );
}
