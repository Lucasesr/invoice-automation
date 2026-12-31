// Tabela fictícia de pedidos de compra. Em produção seria a consulta ao sistema de compras.
import type { PurchaseOrder } from './types.ts';

export const PURCHASE_ORDERS: PurchaseOrder[] = [
  { po: 'PO-2001', supplier: 'Papelaria Horizonte', totalCents: 128450 },
  { po: 'PO-2002', supplier: 'Vale Azul Metais', totalCents: 543000 },
  { po: 'PO-2003', supplier: 'Limpa Forte Serviços', totalCents: 89000 },
  { po: 'PO-2004', supplier: 'Limpa Forte Serviços', totalCents: 124000 },
  { po: 'PO-2005', supplier: 'Gráfica Santa Clara', totalCents: 215000 },
  { po: 'PO-2006', supplier: 'Tecnologia Alvorada', totalCents: 78000 },
  { po: 'PO-2007', supplier: 'Consultoria Pina', totalCents: 300000 },
  { po: 'PO-2008', supplier: 'Papelaria Horizonte', totalCents: 31000 },
  { po: 'PO-2010', supplier: 'Limpa Forte Serviços', totalCents: 45500 },
  { po: 'PO-2011', supplier: 'Consultoria Pina', totalCents: 300000 },
  { po: 'PO-2012', supplier: 'Consultoria Pina', totalCents: 150000 },
  { po: 'PO-2013', supplier: 'Papelaria Horizonte', totalCents: 31000 },
];

export function poTable(list: PurchaseOrder[] = PURCHASE_ORDERS): Map<string, PurchaseOrder> {
  return new Map(list.map((p) => [p.po, p]));
}
