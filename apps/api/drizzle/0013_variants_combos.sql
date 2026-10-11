CREATE TABLE "combo_items" (
	"combo_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"qty" numeric(12, 3) DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "variant_of_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "variant_name" text;--> statement-breakpoint
ALTER TABLE "combo_items" ADD CONSTRAINT "combo_items_combo_id_products_id_fk" FOREIGN KEY ("combo_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "combo_items" ADD CONSTRAINT "combo_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "combo_items_pk" ON "combo_items" USING btree ("combo_id","product_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_variant_of_id_products_id_fk" FOREIGN KEY ("variant_of_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Los componentes del combo viajan dentro del producto (Vender calcula el stock disponible).
CREATE OR REPLACE FUNCTION log_change() RETURNS trigger AS $$
DECLARE
  rec record;
  key text;
  entity text := TG_TABLE_NAME;
BEGIN
  IF TG_OP = 'DELETE' THEN rec := OLD; ELSE rec := NEW; END IF;
  IF TG_TABLE_NAME = 'settings' THEN
    key := rec.key;
  ELSIF TG_TABLE_NAME = 'promotion_products' THEN
    entity := 'promotions';
    key := rec.promotion_id::text;
  ELSIF TG_TABLE_NAME = 'price_list_items' THEN
    entity := 'price_lists';
    key := rec.list_id::text;
  ELSIF TG_TABLE_NAME = 'combo_items' THEN
    entity := 'products';
    key := rec.combo_id::text;
  ELSE
    key := rec.id::text;
  END IF;
  INSERT INTO change_log (entity, entity_id, op)
  VALUES (entity, key, CASE WHEN TG_OP = 'DELETE' AND TG_TABLE_NAME NOT IN ('promotion_products', 'price_list_items', 'combo_items') THEN 'delete' ELSE 'upsert' END);
  PERFORM pg_notify('mostrador_changes', entity);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER combo_items_log_change AFTER INSERT OR UPDATE OR DELETE ON combo_items FOR EACH ROW EXECUTE FUNCTION log_change();
