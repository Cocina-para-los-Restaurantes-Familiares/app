import { DomainEvent, DomainEventBus, DomainEventHandler } from '../domain/domain-event.js';

export class InMemoryEventBus implements DomainEventBus {
  private readonly handlers = new Map<string, Set<DomainEventHandler>>();

  publish<TEvent extends DomainEvent>(event: TEvent): void {
    const set = this.handlers.get(event.type);
    if (!set) return;
    for (const handler of set) {
      handler(event);
    }
  }

  subscribe<TEvent extends DomainEvent>(
    eventType: string,
    handler: DomainEventHandler<TEvent>
  ): () => void {
    let set = this.handlers.get(eventType);
    if (!set) {
      set = new Set();
      this.handlers.set(eventType, set);
    }
    const wrapped = handler as DomainEventHandler;
    set.add(wrapped);
    return () => {
      set?.delete(wrapped);
    };
  }
}
