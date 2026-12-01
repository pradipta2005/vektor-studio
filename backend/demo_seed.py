from datetime import datetime, timedelta
from typing import Any, Dict
import os
import numpy as np
import pandas as pd

from core.lakehouse import LakehouseManager, read_uploaded_file


def seed_enterprise_demo(lakehouse: LakehouseManager) -> Dict[str, Any]:
    """Seed a multi-table E-Commerce dataset (Orders, Customers, Inventory) across Bronze -> Silver -> Gold."""
    rng = np.random.default_rng(2026)

    # 1. Customers
    n_cust = 180
    segments = ["Enterprise", "Mid-Market", "SMB", "Consumer"]
    regions = ["North America", "Europe", "Asia Pacific", "Latin America"]
    tiers = ["Platinum", "Gold", "Silver", "Standard"]
    cust_ids = [f"CUST-{1000 + i}" for i in range(n_cust)]
    signup_base = datetime(2023, 1, 1)
    signup_dates = [(signup_base + timedelta(days=int(rng.integers(0, 1000)))).strftime("%Y-%m-%d") for _ in range(n_cust)]

    customers_df = pd.DataFrame({
        "Customer_ID": cust_ids,
        "Segment": rng.choice(segments, size=n_cust, p=[0.2, 0.3, 0.3, 0.2]),
        "Region": rng.choice(regions, size=n_cust, p=[0.42, 0.28, 0.2, 0.1]),
        "Loyalty_Tier": rng.choice(tiers, size=n_cust, p=[0.15, 0.25, 0.35, 0.25]),
        "Account_Age_Months": rng.integers(2, 48, size=n_cust),
        "Signup_Date": signup_dates,
        "NPS_Score": rng.choice([5, 6, 7, 8, 9, 10], size=n_cust, p=[0.05, 0.08, 0.17, 0.30, 0.25, 0.15]).astype(float),
    })
    customers_df.loc[5:9, "NPS_Score"] = np.nan
    customers_df = pd.concat([customers_df, customers_df.iloc[:3]], ignore_index=True)

    # 2. Inventory
    cat_map = {
        "Cloud Hardware": ["Edge Gateway", "AI Accelerator", "Rack Server", "Smart Switch", "NVMe Array"],
        "Enterprise Software": ["Analytics Suite", "Security Mesh", "ETL Connector", "Data Catalog Pro", "ML Studio"],
        "Office Systems": ["Ergonomic Chair", "Standing Desk", "4K Monitor", "Conferencing Hub", "Docking Station"],
    }
    inv_rows = []
    sku_idx = 1
    for cat, subs in cat_map.items():
        for sub in subs:
            for variant in ("Core", "Pro", "Max"):
                unit_cost = round(float(rng.uniform(45, 950)), 2)
                inv_rows.append({
                    "SKU_ID": f"SKU-{100 + sku_idx}",
                    "Category": cat,
                    "Sub_Category": sub,
                    "Edition": variant,
                    "Unit_Cost": unit_cost,
                    "List_Price": round(unit_cost * float(rng.uniform(1.28, 1.75)), 2),
                    "Stock_On_Hand": int(rng.integers(8, 420)),
                    "Reorder_Level": int(rng.integers(20, 60)),
                    "Supplier_Lead_Days": int(rng.integers(3, 28)),
                })
                sku_idx += 1
    inventory_df = pd.DataFrame(inv_rows)

    # 3. Orders
    n_orders = 720
    order_base = datetime(2025, 1, 1)
    order_dates = sorted([(order_base + timedelta(days=int(rng.integers(0, 365)))).strftime("%Y-%m-%d") for _ in range(n_orders)])
    chosen_skus = rng.integers(0, len(inventory_df), size=n_orders)
    chosen_custs = rng.integers(0, n_cust, size=n_orders)
    quantities = rng.integers(1, 14, size=n_orders)
    discounts = rng.choice([0.0, 0.05, 0.10, 0.15, 0.25, 0.35], size=n_orders, p=[0.38, 0.22, 0.15, 0.12, 0.08, 0.05])
    channels = rng.choice(["Direct Enterprise", "Partner Channel", "Self-Serve Web", "Marketplace"], size=n_orders, p=[0.35, 0.25, 0.28, 0.12])

    order_records = []
    for i in range(n_orders):
        sku = inventory_df.iloc[chosen_skus[i]]
        cust = customers_df.iloc[chosen_custs[i]]
        qty = int(quantities[i])
        disc = float(discounts[i])
        gross = sku["List_Price"] * qty
        net_sales = round(gross * (1.0 - disc), 2)
        cogs = round(sku["Unit_Cost"] * qty * float(rng.uniform(0.95, 1.08)), 2)
        profit = round(net_sales - cogs, 2)
        order_records.append({
            "Order_ID": f"ORD-ENT-{2000 + i}",
            "Order_Date": order_dates[i],
            "Customer_ID": cust["Customer_ID"],
            "Region": cust["Region"],
            "Segment": cust["Segment"],
            "SKU_ID": sku["SKU_ID"],
            "Category": sku["Category"],
            "Sub_Category": sku["Sub_Category"],
            "Channel": channels[i],
            "Quantity": qty,
            "Discount": disc,
            "Sales": net_sales,
            "Profit": profit,
            "Customer_Rating": float(rng.choice([2, 3, 4, 5], p=[0.08, 0.20, 0.42, 0.30])),
        })

    orders_df = pd.DataFrame(order_records)
    orders_df.loc[15:21, "Customer_Rating"] = np.nan
    orders_df.loc[60:63, "Channel"] = np.nan

    lakehouse.ingest_to_bronze(orders_df, "enterprise_orders_raw", "enterprise_orders_2025.csv")
    lakehouse.ingest_to_bronze(customers_df, "enterprise_customers_raw", "enterprise_customers.json")
    lakehouse.ingest_to_bronze(inventory_df, "enterprise_inventory_raw", "enterprise_inventory.parquet")

    lakehouse.promote_to_silver("bronze.enterprise_orders_raw", "enterprise_orders_clean")
    lakehouse.promote_to_silver("bronze.enterprise_customers_raw", "enterprise_customers_clean")
    lakehouse.promote_to_silver("bronze.enterprise_inventory_raw", "enterprise_inventory_clean")

    lakehouse.create_gold_from_sql(
        gold_table="enterprise_regional_kpis",
        sql_query="""
        SELECT
            Region,
            Category,
            COUNT(*) AS total_orders,
            ROUND(SUM(Sales), 2) AS total_sales,
            ROUND(SUM(Profit), 2) AS total_profit,
            ROUND((SUM(Profit) / NULLIF(SUM(Sales), 0)) * 100, 2) AS profit_margin_pct,
            ROUND(AVG(Customer_Rating), 2) AS avg_rating
        FROM silver.enterprise_orders_clean
        GROUP BY Region, Category
        ORDER BY total_sales DESC
        """,
        source_fqn="silver.enterprise_orders_clean",
        description="Enterprise regional revenue, profit margin, and CSAT KPIs",
    )

    lakehouse.create_gold_from_sql(
        gold_table="enterprise_customer_ltv",
        sql_query="""
        SELECT
            c.Customer_ID,
            c.Segment,
            c.Loyalty_Tier,
            c.Region,
            c.NPS_Score,
            COUNT(o.Order_ID) AS order_count,
            ROUND(COALESCE(SUM(o.Sales), 0), 2) AS lifetime_revenue,
            ROUND(COALESCE(SUM(o.Profit), 0), 2) AS lifetime_profit
        FROM silver.enterprise_customers_clean c
        LEFT JOIN silver.enterprise_orders_clean o ON c.Customer_ID = o.Customer_ID
        GROUP BY c.Customer_ID, c.Segment, c.Loyalty_Tier, c.Region, c.NPS_Score
        ORDER BY lifetime_revenue DESC
        """,
        source_fqn="silver.enterprise_customers_clean",
        description="Joined Customer 360 LTV & profitability view",
    )

    # Also seed sample_sales_data.csv if present so default references work seamlessly
    sample_csv = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_sales_data.csv")
    if os.path.exists(sample_csv):
        sales_df = read_uploaded_file(sample_csv, "sample_sales_data.csv")
        lakehouse.ingest_to_bronze(sales_df, "sales_raw", "sample_sales_data.csv")
        lakehouse.promote_to_silver("bronze.sales_raw", "sales_clean")
        lakehouse.auto_build_gold_star_schema("silver.sales_clean")

    return {
        "status": "seeded",
        "orders_rows": len(orders_df),
        "customers_rows": len(customers_df),
        "inventory_rows": len(inventory_df),
    }
