import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SButton,
  SEmptyState,
  SFilterPill,
  SHeader,
  SInlineError,
  SModalSheet,
  SStatusBadge,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { formatBDT, SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { Product } from '@/types/models';

export default function ProductsScreen() {
  const {
    isAdmin,
    products,
    loadingProducts,
    hasLoadedProducts,
    productsError,
    refreshProducts,
    showToast,
  } = useApp();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [stock, setStock] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort();
  }, [products]);

  const activeCount = useMemo(
    () => products.filter((p) => p.active).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter === 'low_stock' && !(p.active && p.stock <= 5)) return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'low_stock' &&
        p.category.trim() !== categoryFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryFilter]);

  const openCreate = () => {
    triggerHaptic('light');
    setEditing(null);
    setName('');
    setSku('');
    setPrice('');
    setCategory('');
    setStock('10');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (prod: Product) => {
    if (!isAdmin) return;
    triggerHaptic('light');
    setEditing(prod);
    setName(prod.name);
    setSku(prod.sku);
    setPrice(String(prod.price));
    setCategory(prod.category);
    setStock(String(prod.stock));
    setActive(prod.active);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Product name is required', 'error');
      return;
    }
    const parsedPrice = Number(price);
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      showToast('Enter a valid price', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        await api.updateProduct({
          id: editing._id,
          name: name.trim(),
          sku: sku.trim(),
          price: parsedPrice,
          category: category.trim() || 'General',
          stock: Math.max(0, Number(stock) || 0),
          active,
        });
        showToast('Product updated', 'success');
      } else {
        await api.createProduct({
          name: name.trim(),
          sku: sku.trim(),
          price: parsedPrice,
          category: category.trim() || 'General',
          stock: Math.max(0, Number(stock) || 0),
          active,
        });
        showToast('Product added', 'success');
      }
      triggerHaptic('success');
      setModalOpen(false);
      await refreshProducts();
    } catch (err: any) {
      showToast(err?.message || 'Could not save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    const target = editing;
    const runDelete = async () => {
      try {
        await api.deleteProduct(target._id);
        setModalOpen(false);
        showToast('Product deleted', 'info');
        await refreshProducts();
      } catch (err: any) {
        showToast(err?.message || 'Delete failed', 'error');
      }
    };

    if (process.env.EXPO_OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Delete "${target.name}"?`)) {
        runDelete();
      }
      return;
    }

    Alert.alert('Delete Product', `Remove "${target.name}" from the catalog?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: runDelete },
    ]);
  };

  return (
    <View style={styles.root}>
      <SHeader
        title="Products"
        subtitle={`${activeCount} active · ${products.length} total items`}
        rightSlot={
          isAdmin ? (
            <Pressable
              onPress={openCreate}
              style={({ pressed }) => [
                styles.headerAddBtn,
                pressed && { opacity: 0.8 },
              ]}
            >
              <MaterialIcons name="add" size={17} color={SteadfastTheme.primaryDark} />
              <Text style={styles.headerAddText}>Add</Text>
            </Pressable>
          ) : null
        }
      />

      <View style={styles.curvedSheet}>
        <View style={styles.topControls}>
          <View style={styles.searchBar}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search name, SKU or category…"
              placeholderTextColor={SteadfastTheme.muted}
              style={styles.searchInput}
            />
            {search ? (
              <Pressable onPress={() => setSearch('')} style={{ padding: 4 }} hitSlop={8}>
                <MaterialIcons name="close" size={18} color={SteadfastTheme.onSurfaceVariant} />
              </Pressable>
            ) : null}
            <View style={styles.searchAccentBtn}>
              <MaterialIcons name="search" size={19} color="#FFFFFF" />
            </View>
          </View>

          {products.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              <SFilterPill
                label="All"
                count={products.length}
                selected={categoryFilter === 'all'}
                onPress={() => setCategoryFilter('all')}
              />
              <SFilterPill
                label="Low Stock"
                selected={categoryFilter === 'low_stock'}
                onPress={() => setCategoryFilter('low_stock')}
              />
              {categories.map((cat) => (
                <SFilterPill
                  key={cat}
                  label={cat}
                  selected={categoryFilter === cat}
                  onPress={() => setCategoryFilter(cat)}
                />
              ))}
            </ScrollView>
          ) : null}
        </View>

        {productsError ? (
          <SInlineError message={productsError} onRetry={refreshProducts} />
        ) : null}

        {!hasLoadedProducts && loadingProducts ? (
          <View style={styles.centerLoader}>
            <ActivityIndicator size="large" color={SteadfastTheme.primary} />
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item._id}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={loadingProducts}
                onRefresh={refreshProducts}
                tintColor={SteadfastTheme.primary}
                colors={[SteadfastTheme.primary]}
              />
            }
            ListEmptyComponent={
              <SEmptyState
                icon={search ? 'search-off' : 'inventory-2'}
                title={search ? 'No matching products' : 'No products found'}
                subtitle={
                  search
                    ? 'Try a different product name or SKU.'
                    : categoryFilter !== 'all'
                    ? 'No products in this filter.'
                    : isAdmin
                    ? 'Add catalog items so staff can attach them quickly to orders.'
                    : 'Your Admin has not added products yet.'
                }
                action={
                  search ? (
                    <SButton
                      label="Clear Search"
                      variant="mint"
                      compact
                      onPress={() => setSearch('')}
                    />
                  ) : categoryFilter !== 'all' ? (
                    <SButton
                      label="Show All"
                      variant="mint"
                      compact
                      onPress={() => setCategoryFilter('all')}
                    />
                  ) : isAdmin ? (
                    <SButton label="Add Product" icon="add" onPress={openCreate} />
                  ) : undefined
                }
              />
            }
            renderItem={({ item }) => {
              const isLow = item.active && item.stock <= 5;
              const stockBadge = !item.active
                ? {
                    label: 'Inactive',
                    color: SteadfastTheme.muted,
                    bg: SteadfastTheme.surfaceVariant,
                    border: SteadfastTheme.outline,
                  }
                : isLow
                ? {
                    label: `${item.stock} left`,
                    color: SteadfastTheme.warning,
                    bg: SteadfastTheme.warningContainer,
                    border: SteadfastTheme.warningBorder,
                  }
                : {
                    label: `${item.stock} in stock`,
                    color: SteadfastTheme.success,
                    bg: SteadfastTheme.successContainer,
                    border: SteadfastTheme.successBorder,
                  };

              return (
                <Pressable
                  disabled={!isAdmin}
                  onPress={() => openEdit(item)}
                  style={({ pressed }) => [
                    styles.prodCard,
                    pressed && isAdmin && { backgroundColor: SteadfastTheme.surfaceSubtle },
                  ]}
                >
                  <View
                    style={[
                      styles.prodIconBox,
                      !item.active && { backgroundColor: SteadfastTheme.surfaceVariant },
                    ]}
                  >
                    <MaterialIcons
                      name="inventory-2"
                      size={20}
                      color={item.active ? SteadfastTheme.primaryDark : SteadfastTheme.muted}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.name, !item.active && { color: SteadfastTheme.muted }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {item.sku ? `${item.sku} · ` : ''}
                      {item.category || 'General'}
                    </Text>
                    <View style={{ marginTop: 6, flexDirection: 'row' }}>
                      <SStatusBadge
                        label={stockBadge.label}
                        color={stockBadge.color}
                        bg={stockBadge.bg}
                        border={stockBadge.border}
                      />
                    </View>
                  </View>

                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={[styles.price, SteadfastTheme.tabularNums]}>
                      {formatBDT(item.price)}
                    </Text>
                    {isAdmin ? (
                      <MaterialIcons
                        name="chevron-right"
                        size={19}
                        color={SteadfastTheme.muted}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </View>

      <SModalSheet
        visible={modalOpen}
        title={editing ? 'Edit Product' : 'New Product'}
        subtitle="Products appear in New Order for fast selection"
        onClose={() => setModalOpen(false)}
      >
        <STextField
          label="Product Name"
          placeholder="e.g., Premium Cotton Panjabi"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.twoCol}>
          <STextField
            label="Price (৳)"
            placeholder="1450"
            value={price}
            onChangeText={setPrice}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
          <STextField
            label="Stock"
            placeholder="50"
            value={stock}
            onChangeText={setStock}
            keyboardType="numeric"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <View style={styles.twoCol}>
          <STextField
            label="SKU (optional)"
            placeholder="PNJ-001"
            value={sku}
            onChangeText={setSku}
            containerStyle={{ flex: 1 }}
          />
          <STextField
            label="Category"
            placeholder="Apparel"
            value={category}
            onChangeText={setCategory}
            containerStyle={{ flex: 1 }}
          />
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.switchLabel}>Available in order form</Text>
          <Switch
            value={active}
            onValueChange={setActive}
            trackColor={{
              false: SteadfastTheme.outline,
              true: SteadfastTheme.primaryBorder,
            }}
            thumbColor={active ? SteadfastTheme.primary : '#f4f3f4'}
          />
        </View>

        <SButton
          label={editing ? 'Save Changes' : 'Add Product'}
          icon="check-circle"
          loading={saving}
          onPress={handleSave}
          style={{ marginTop: 8 }}
        />

        {editing ? (
          <SButton
            label="Delete Product"
            variant="dangerSoft"
            icon="delete-outline"
            compact
            onPress={handleDelete}
            style={{ marginTop: 10 }}
          />
        ) : null}
      </SModalSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SteadfastTheme.primary,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: SteadfastTheme.radius.pill,
  },
  headerAddText: {
    fontSize: 13,
    fontWeight: '700',
    color: SteadfastTheme.primaryDark,
  },
  curvedSheet: {
    flex: 1,
    backgroundColor: SteadfastTheme.canvas,
    borderTopLeftRadius: SteadfastTheme.radius.xl,
    borderTopRightRadius: SteadfastTheme.radius.xl,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  topControls: {
    paddingTop: SteadfastTheme.space.lg,
    paddingBottom: 6,
  },
  searchBar: {
    marginHorizontal: SteadfastTheme.space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    paddingLeft: 14,
    paddingRight: 5,
    height: 46,
    gap: 6,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    color: SteadfastTheme.onSurface,
  },
  searchAccentBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: {
    paddingHorizontal: SteadfastTheme.space.lg,
    gap: 8,
    paddingBottom: 6,
  },
  centerLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingTop: 4,
    paddingBottom: 32,
  },
  prodCard: {
    marginHorizontal: SteadfastTheme.space.lg,
    marginBottom: 10,
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  prodIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    backgroundColor: SteadfastTheme.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  sub: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 2,
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: SteadfastTheme.onSurface,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginBottom: 6,
  },
  switchLabel: {
    fontSize: 14.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
});
