const roundTo = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

/** 単価（円）。サーバーと同じく、小数第4位までにする */
export const unitPrice = (price: number, quantity: number) => roundTo(price / quantity, 4);

/** 材料1件の原価（円）。サーバーと同じく、小数第2位までにする。調味料は1円未満になることがある */
export const materialCost = (pricePerUnit: number, amount: number) => roundTo(pricePerUnit * amount, 2);

/** 原価の合計（円） */
export const sumCosts = (items: { cost: number }[]) => roundTo(items.reduce((sum, item) => sum + item.cost, 0), 2);
