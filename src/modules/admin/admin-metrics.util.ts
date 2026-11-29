import { KitchenState } from '../../types';

export interface AdminSalesMetrics {
  totalOrders: number;
  activeOrdersCount: number;
  deliveredOrders: number;
  occupiedTables: number;
  confirmedSalesPen: number;
  inTransitSalesPen: number;
  totalSalesPen: number;
  pendingConflictsCount: number;
}

export function computeAdminSalesMetrics(state: KitchenState): AdminSalesMetrics {
  const activeOrders = state.orders.filter(
    (o) => o.status !== 'entregado' && o.status !== 'cancelado'
  );
  const deliveredOrders = state.orders.filter((o) => o.status === 'entregado').length;
  const occupiedTables = state.tables.filter(
    (t) => t.status === 'ocupada' || t.status === 'por_entregar'
  ).length;

  const dishPriceMap = new Map(state.dishes.map((d) => [d.id, d.price_pen]));

  const confirmedSalesPen = state.orders
    .filter((o) => o.status !== 'cancelado')
    .reduce((sum, o) => {
      const orderDelivered = o.status === 'entregado';
      return (
        sum +
        o.units
          .filter((u) => orderDelivered || u.status === 'entregada')
          .reduce((uSum, u) => uSum + (dishPriceMap.get(u.dish_id) ?? 0), 0)
      );
    }, 0);

  const inTransitSalesPen = activeOrders.reduce(
    (sum, o) =>
      sum +
      o.units
        .filter((u) => u.status !== 'cancelada' && u.status !== 'entregada')
        .reduce((uSum, u) => uSum + (dishPriceMap.get(u.dish_id) ?? 0), 0),
    0
  );

  return {
    totalOrders: state.orders.length,
    activeOrdersCount: activeOrders.length,
    deliveredOrders,
    occupiedTables,
    confirmedSalesPen,
    inTransitSalesPen,
    totalSalesPen: confirmedSalesPen + inTransitSalesPen,
    pendingConflictsCount: state.conflicts.filter((c) => c.status === 'pendiente').length,
  };
}
