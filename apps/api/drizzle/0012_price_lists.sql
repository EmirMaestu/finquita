CREATE TABLE "price_list_items" (
	"list_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"price_cents" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_lists" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"percent_bp" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "price_list_id" uuid;--> statement-breakpoint
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_list_id_price_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."price_lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "price_list_items_pk" ON "price_list_items" USING btree ("list_id","product_id");--> statement-breakpoint
-- Las listas de precios bajan a los dispositivos (Vender sin conexión), con sus precios propios.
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
  ELSE
    key := rec.id::text;
  END IF;
  INSERT INTO change_log (entity, entity_id, op)
  VALUES (entity, key, CASE WHEN TG_OP = 'DELETE' AND TG_TABLE_NAME NOT IN ('promotion_products', 'price_list_items') THEN 'delete' ELSE 'upsert' END);
  PERFORM pg_notify('mostrador_changes', entity);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER price_lists_log_change AFTER INSERT OR UPDATE OR DELETE ON price_lists FOR EACH ROW EXECUTE FUNCTION log_change();
--> statement-breakpoint
CREATE TRIGGER price_list_items_log_change AFTER INSERT OR UPDATE OR DELETE ON price_list_items FOR EACH ROW EXECUTE FUNCTION log_change();
