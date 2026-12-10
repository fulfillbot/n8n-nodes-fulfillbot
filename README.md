# n8n-nodes-fulfillbot

Use [Fulfillbot](https://fulfillbot.com) in your [n8n](https://n8n.io) workflows. Fulfillbot is a China sourcing agent that finds suppliers, inspects goods and ships dropshipping and bulk orders.

The package adds two nodes:

- **Fulfillbot** creates and reads orders, shipments, sourcing requests and more.
- **Fulfillbot Trigger** starts a workflow when an order, shipment, purchase order, quote or top-up changes.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Trigger](#trigger) · [Charges](#charges) · [Retries and limits](#retries-and-limits) · [Examples](#examples) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

In n8n, open **Settings → Community nodes**, select **Install** and enter `n8n-nodes-fulfillbot`. See the [n8n guide to community nodes](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

You need a Fulfillbot account with API access.

1. In the [Fulfillbot portal](https://app.fulfillbot.com), open **Settings → API access**. If API access isn't on for your account yet, request it there.
2. Create a key and choose **Full access (n8n and other automation tools)**. Copy the key; it is shown only once.
3. In n8n, create a **Fulfillbot API** credential and paste the key. Leave the API Base URL as it is.

With basic API access you can't choose **Full access**. Choose **Custom** and tick what you need: viewing data, submitting requests and the trigger work. Creating orders and shipments needs full API access.

To replace a key, deactivate the workflows that use the trigger, change the key in the credential and activate them again. Then revoke the old key.

## Operations

| Resource | Operations |
| --- | --- |
| Account | Get |
| Inventory | Get Many |
| Order | Cancel, Create, Get, Get Many, Preview, Update |
| Product | Get, Get Many |
| Purchase Order | Get, Get Many |
| Quote | Get, Get Many |
| Request | Create Reorder Request, Create Sourcing Request, Get, Get Many |
| Shipment | Cancel, Confirm, Create, Estimate, Get, Get Many |
| SKU Mapping | Create |
| Wallet | Get Balance, Get Many Top-Ups, Get Many Transactions |

Good to know:

- Amounts in the output are whole cents, in fields that end in `Cents`. The only amount you enter is the target price of a sourcing request, in US dollars.
- **Items** can be filled in by hand or given as JSON when they come from an earlier node. JSON items use the field names of the API, for example `[{"customerSku": "TEE-BLK-M", "qty": 1}]`.
- **Order → Update** keeps everything you don't change, except the shipping channel: it goes back to your preference for the country unless you set it. Only orders that need attention can be updated or cancelled.
- **Shipment → Create** ships by air. To change that, add **Transport Mode** or **Shipping Channel ID** under **Additional Fields**.
- **SKU Mapping → Create** gives an error when the SKU is already mapped to another product. To move it, add **Options → Move If Already Mapped**.
- **Shipment → Confirm** needs the `version` from **Shipment → Get**.
- Paying, topping up and accepting quotes aren't possible through the API. Do these in the portal.

## Trigger

Pick one or more events:

| Event | When |
| --- | --- |
| New Quote | We sent you a quote |
| Order Needs Payment | Your balance didn't cover the shipping fee |
| Order Status Changed | A dropship order was created or its status changed |
| Purchase Order Status Changed | A purchase order was created or its status changed |
| Shipment Status Changed | A bulk shipment of your stock was created or its status changed |
| Shipment Tracking Added | A bulk shipment got tracking numbers |
| Top-Up Approved | Money was added to your wallet |

n8n subscribes when you activate the workflow and unsubscribes when you deactivate it. You can see the subscription in the portal under **Settings → API access**.

- Your n8n needs a public `https` address. n8n Cloud has one. On your own server, set `N8N_WEBHOOK_URL` (`WEBHOOK_URL` in older versions).
- Every request is checked against its signature. Others are refused.
- The API key needs **Full access**. With a **Custom** key, tick subscribing to webhook events and viewing the data the events are about.
- Fulfillbot sends only the ID and the new status, and the trigger adds the complete record as `record`. If the record can't be read, `record` is `null` and `recordError` says why. To get only the ID and the status, add **Options → Fetch Full Record** and turn it off.
- An event can arrive more than once. Use `eventId` to skip repeats.
- To try it, select **Listen for test event** in n8n and then **Send test event** on the endpoint's page in the portal, or change something real.

## Charges

Creating or updating an order and mapping a SKU can use your wallet balance:

- When an order has no problems, we reserve its stock and hold the estimated shipping and handling fee.
- When our warehouse weighs the parcel, the fee is charged to your wallet automatically.
- If auto purchase is on and an order is short of stock, we place and pay for a purchase order automatically, within the limits you set.

These steps run only after you turn on **I Understand the Charges** in the node. You do this once per step. An expression or an AI agent can't turn it on.

Sourcing and reorder requests, estimates and previews never charge your wallet.

## Retries and limits

- With **Retry On Fail**, n8n can repeat a step that failed halfway. The node marks every attempt, so an order, shipment or request is created only once.
- Running a workflow again by hand is a new attempt. Add **Store Order Number** under **Additional Fields**; it must be unique among your orders. Or set your own **Idempotency Key** under **Options**. Fulfillbot remembers the result for a key for 24 hours, also when it was an error.
- The API limits how many requests you can send per minute. The node waits and continues by itself, so long lists take a while. It doesn't wait for the daily limit, or when an AI agent calls it.
- If you let a workflow continue when a step fails, the failed item has `error.message`, `error.code` and `error.description`. The [error codes](https://docs.fulfillbot.com/developers/errors) don't change, so use `{{ $json.error.code }}` in conditions.

## Examples

**Tell your team when an order ships.** Fulfillbot Trigger (Order Status Changed) → If `{{ $json.status }}` is `SHIPPED` → Slack: `Order {{ $json.record.storeOrderNo }} shipped. Tracking: {{ $json.record.fulfilment.trackingNo }}`

**Turn a spreadsheet row into a sourcing request.** Google Sheets Trigger (row added) → Fulfillbot (Request → Create Sourcing Request), with the product link, title and quantity from the row.

## Compatibility

Tested with n8n 2.50.8.

## Resources

- [Fulfillbot for n8n](https://docs.fulfillbot.com/developers/n8n)
- [Fulfillbot API reference](https://docs.fulfillbot.com/developers)
- [Report a problem](https://github.com/fulfillbot/n8n-nodes-fulfillbot/issues)

## License

[MIT](LICENSE.md)
