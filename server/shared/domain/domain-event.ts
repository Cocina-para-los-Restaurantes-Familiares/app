export interface DomainEvent<TPayload = unknown> {
  readonly type: string;
  readonly occurredAt: string;
  readonly payload: TPayload;
}

export type DomainEventHandler<TEvent extends DomainEvent = DomainEvent> = (event: TEvent) => void;

export interface DomainEventBus {
  publish<TEvent extends DomainEvent>(event: TEvent): void;
  subscribe<TEvent extends DomainEvent>(eventType: string, handler: DomainEventHandler<TEvent>): () => void;
}
