import { accountDescription } from './account';
import { inventoryDescription } from './inventory';
import { orderDescription } from './order';
import { productDescription } from './product';
import { purchaseOrderDescription } from './purchase-order';
import { quoteDescription } from './quote';
import { requestDescription } from './request';
import { shipmentDescription } from './shipment';
import { skuMappingDescription } from './sku-mapping';
import { walletDescription } from './wallet';

export const descriptions = [
	...accountDescription,
	...inventoryDescription,
	...orderDescription,
	...productDescription,
	...purchaseOrderDescription,
	...quoteDescription,
	...requestDescription,
	...shipmentDescription,
	...skuMappingDescription,
	...walletDescription,
];
