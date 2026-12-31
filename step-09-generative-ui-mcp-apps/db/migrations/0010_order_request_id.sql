-- One press of "Save order" has one request ID. If the answer gets lost and the form sends
-- the request again, the same ID leads to the order that is already there.
-- It is empty for older orders and for orders saved without the form.
ALTER TABLE orders ADD COLUMN request_id uuid;

-- The code looks for the ID before it saves. This rule holds even if the code is wrong.
-- It is for each company, so one company can never run into another's ID.
ALTER TABLE orders ADD CONSTRAINT orders_request_id_once UNIQUE (org_id, request_id);
COMMENT ON COLUMN orders.request_id IS 'The ID of the request that saved this order, so that sending it again saves nothing new';
