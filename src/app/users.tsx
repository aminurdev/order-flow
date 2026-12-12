import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import {
  SButton,
  SEmptyState,
  SHeader,
  SModalSheet,
  SSegmentedControl,
  SSkeleton,
  SSkeletonGroup,
  SStatusBadge,
  STextField,
  triggerHaptic,
} from '@/components/steadfast-ui';
import { SteadfastTheme } from '@/constants/steadfast-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { User, UserRole } from '@/types/models';

export default function TeamUsersScreen() {
  const {
    user,
    isAdmin,
    users,
    refreshUsers,
    upsertUserCache,
    deleteUserCache,
    showToast,
  } = useApp();
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      await refreshUsers();
    } finally {
      setLoading(false);
    }
  }, [isAdmin, refreshUsers]);

  useEffect(() => {
    // Silent background refresh while cached users render immediately
    if (isAdmin) {
      void refreshUsers();
    }
  }, [isAdmin, refreshUsers]);

  const openCreate = () => {
    triggerHaptic('light');
    setEditing(null);
    setName('');
    setEmail('');
    setPhone('');
    setPassword('');
    setRole('user');
    setActive(true);
    setModalOpen(true);
  };

  const openEdit = (target: User) => {
    triggerHaptic('light');
    setEditing(target);
    setName(target.name);
    setEmail(target.email);
    setPhone(target.phone || '');
    setPassword('');
    setRole(target.role);
    setActive(target.active);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Name is required', 'error');
      return;
    }
    if (!editing && (!email.trim() || !password.trim())) {
      showToast('Email and password are required', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const updated = await api.updateUser({
          id: editing._id,
          name: name.trim(),
          phone: phone.trim(),
          role,
          active,
          password: password.trim() || undefined,
        });
        await upsertUserCache(updated);
        showToast('User updated', 'success');
      } else {
        const created = await api.createUser({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password: password.trim(),
          role,
        });
        await upsertUserCache(created);
        showToast('User created', 'success');
      }
      triggerHaptic('success');
      setModalOpen(false);
    } catch (err: any) {
      showToast(err?.message || 'Could not save user', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!editing || editing._id === user?._id) return;
    const target = editing;
    const run = async () => {
      try {
        await api.deleteUser(target._id);
        await deleteUserCache(target._id);
        setModalOpen(false);
        showToast('User removed', 'info');
      } catch (err: any) {
        showToast(err?.message || 'Delete failed', 'error');
      }
    };

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`Delete ${target.name}?`)) {
        run();
      }
      return;
    }

    Alert.alert('Delete User', `Remove ${target.name} (${target.email})?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: run },
    ]);
  };

  if (!isAdmin) {
    return (
      <View style={styles.root}>
        <SHeader title="Team & Users" onBack={() => router.back()} />
        <View style={styles.curvedSheet}>
          <SEmptyState
            icon="lock"
            title="Admin access only"
            subtitle="Only Admins can create and manage user accounts."
            action={<SButton label="Go Back" onPress={() => router.back()} />}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <SHeader
        title="Team & Users"
        subtitle={`${users.length} account${users.length === 1 ? '' : 's'}`}
        onBack={() => router.back()}
        rightSlot={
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
        }
      />

      <View style={styles.curvedSheet}>
        {loading && users.length === 0 ? (
          <ScrollView
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            <SSkeletonGroup>
              {[0, 1, 2, 3].map((i) => (
                <View key={i} style={styles.userCard}>
                  <SSkeleton width={44} height={44} radius={22} />
                  <View style={{ flex: 1, gap: 5 }}>
                    <SSkeleton width="56%" height={15} radius={6} />
                    <SSkeleton width="68%" height={12} radius={5} />
                    <SSkeleton width={72} height={22} radius={999} style={{ marginTop: 2 }} />
                  </View>
                </View>
              ))}
            </SSkeletonGroup>
          </ScrollView>
        ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={loadUsers}
              tintColor={SteadfastTheme.primary}
              colors={[SteadfastTheme.primary]}
            />
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openEdit(item)}
              style={({ pressed }) => [
                styles.userCard,
                pressed && { backgroundColor: SteadfastTheme.surfaceSubtle },
              ]}
            >
              <View
                style={[
                  styles.avatar,
                  item.role === 'admin' && {
                    backgroundColor: SteadfastTheme.primaryContainer,
                    borderColor: SteadfastTheme.primaryBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.avatarText,
                    item.role === 'admin' && { color: SteadfastTheme.primaryDark },
                  ]}
                >
                  {item.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                  {item._id === user?._id ? ' (You)' : ''}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {item.email}
                </Text>
                <View style={styles.badgeRow}>
                  <SStatusBadge
                    label={item.role === 'admin' ? 'Admin' : 'Staff Agent'}
                    color={
                      item.role === 'admin'
                        ? SteadfastTheme.primaryDark
                        : SteadfastTheme.onSurfaceVariant
                    }
                    bg={
                      item.role === 'admin'
                        ? SteadfastTheme.primaryContainer
                        : SteadfastTheme.surfaceVariant
                    }
                    border={
                      item.role === 'admin'
                        ? SteadfastTheme.primaryBorder
                        : SteadfastTheme.outline
                    }
                  />
                  {!item.active ? (
                    <SStatusBadge
                      label="Disabled"
                      color={SteadfastTheme.error}
                      bg={SteadfastTheme.errorContainer}
                      border={SteadfastTheme.errorBorder}
                    />
                  ) : null}
                </View>
              </View>
              <MaterialIcons name="chevron-right" size={20} color={SteadfastTheme.muted} />
            </Pressable>
          )}
        />
        )}
      </View>

      <SModalSheet
        visible={modalOpen}
        title={editing ? 'Edit User' : 'Create User'}
        subtitle="Manage team access to OrderFlow"
        onClose={() => setModalOpen(false)}
      >
        <STextField
          label="Full Name"
          placeholder="Rahim Uddin"
          value={name}
          onChangeText={setName}
        />
        {!editing ? (
          <STextField
            label="Email"
            placeholder="rahim@company.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        ) : null}
        <STextField
          label="Phone (optional)"
          placeholder="01712345678"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        <STextField
          label={editing ? 'New Password (optional)' : 'Password'}
          placeholder={editing ? 'Leave blank to keep current' : 'Min 4 characters'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <Text style={styles.fieldLbl}>Role</Text>
        <SSegmentedControl<UserRole>
          value={role}
          onChange={setRole}
          options={[
            { key: 'user', label: 'Staff Agent', icon: 'badge' },
            { key: 'admin', label: 'Admin', icon: 'storefront' },
          ]}
          style={{ marginBottom: 10 }}
        />

        {editing && editing._id !== user?._id ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLbl}>Account active</Text>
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
        ) : null}

        <SButton
          label={editing ? 'Save Changes' : 'Create Account'}
          icon="check-circle"
          loading={saving}
          onPress={handleSave}
          style={{ marginTop: 12 }}
        />

        {editing && editing._id !== user?._id ? (
          <SButton
            label="Delete User"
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
  listContent: {
    padding: SteadfastTheme.space.lg,
    paddingBottom: 32,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SteadfastTheme.surface,
    borderRadius: SteadfastTheme.radius.lg,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: SteadfastTheme.outlineVariant,
    padding: 14,
    gap: 12,
    marginBottom: 10,
    boxShadow: SteadfastTheme.shadows.subtle,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: SteadfastTheme.surfaceVariant,
    borderWidth: 1,
    borderColor: SteadfastTheme.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '800',
    color: SteadfastTheme.onSurfaceVariant,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: SteadfastTheme.onSurface,
  },
  sub: {
    fontSize: 12.5,
    color: SteadfastTheme.onSurfaceVariant,
    marginTop: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  fieldLbl: {
    fontSize: 12.5,
    fontWeight: '700',
    color: SteadfastTheme.onSurfaceVariant,
    marginBottom: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  switchLbl: {
    fontSize: 14.5,
    fontWeight: '600',
    color: SteadfastTheme.onSurface,
  },
});
