import { App } from "./script.js";

export function registerActions(actions) {
  actions.register({
    name: "get_grocery_state",
    description: "Read the item ids and names, the quantities and budget on the page, and the latest comparison.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => App.page.getState(),
  });
  actions.register({
    name: "compare_shops",
    description: "Fill the visitor's grocery list on the page and compare both demo shops, including hidden fees. Returns real totals and a version. Does not order.",
    effect: "write",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["items"],
      properties: {
        items: { type: "array", minItems: 1, maxItems: App.page.ids().length, items: {
          type: "object", additionalProperties: false, required: ["id", "quantity"],
          properties: { id: { type: "string", enum: App.page.ids() }, quantity: { type: "integer", minimum: 1, maximum: 20 } } } },
        budget: { type: "integer", minimum: 0, description: "Budget in PKR, only if the visitor gave one." },
      },
    },
    execute: args => App.page.compare(args),
  });
  actions.register({
    name: "place_demo_order",
    description: "Place a simulated order at the cheapest shop of the latest comparison. Call only when the visitor asks to order. First read the state to get the current version. The browser asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["expectedVersion"],
      properties: { expectedVersion: { type: "integer", minimum: 0 } },
    },
    execute: args => App.page.placeOrder(args),
  });
}
