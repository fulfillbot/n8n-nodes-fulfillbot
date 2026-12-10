# Changelog

## 0.3.0

Changes from the second n8n review.

- **Order → Create** and **Order → Preview** need **Recipient Name**, **Address Line 1** and **City**. Without them we can't ship an order. **State or Province**, **Postal Code** and **Store Order Number** are now under **Additional Fields**.
- The same for the other optional fields: **State or Province** and **Postal Code** (Shipment → Create), **Postal Code** (Shipment → Estimate) and **Reason** (Order → Cancel) are now under **Additional Fields**.
- If a workflow from an earlier version filled in one of the moved fields, add it again under **Additional Fields** after you update.

## 0.2.0

Changes from the n8n review.

- **Transport Mode** (Shipment → Create) is now under **Additional Fields**, **Move If Already Mapped** (SKU Mapping → Create) and **Fetch Full Record** (Fulfillbot Trigger) are under **Options**. If you changed one of them in 0.1.0, set it again after you update: until then shipments go by air, a mapped SKU isn't moved and the trigger adds the full record.
- The notes about charges and about updating an order are now in the descriptions of **I Understand the Charges** and **Update Fields**.

## 0.1.0

First release.

- **Fulfillbot** node: orders, shipments, sourcing and reorder requests, quotes, purchase orders, products, inventory, SKU mappings and wallet.
- **Fulfillbot Trigger** node: starts a workflow when an order, shipment, purchase order, quote or top-up changes.
