import { Icon } from 'stellar/ui';

export default function ActivityIcon() {
  return (
    <span aria-hidden="true" style={{ display: 'grid', lineHeight: 0 }}>
      <Icon name="ArrowRight" size={11} />
      <Icon name="ArrowLeft" size={11} />
    </span>
  );
}
