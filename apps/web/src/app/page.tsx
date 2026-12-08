import { demoTicket } from './demo-ticket';
import { DemoWorkspace } from './demo/demo-workspace';

export default function HomePage() {
  return <DemoWorkspace role="customer" ticket={demoTicket} />;
}
