import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  GButton,
  GChip,
  GEmptyState,
  GModalSheet,
  GTextField,
  triggerHaptic,
} from '@/components/google-ui';
import { GoogleTheme } from '@/constants/google-theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/services/api';
import { User, UserRole } from '@/types/models';

export default function TeamUsersScreen() {
  const { user, isAdmin, showToast } = useApp();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);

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
      const list = await api.listUsers();
      setUsers(list);
    } catch (err: any) {
      showToast(err?.message || 'Could not load users', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, showToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreate = () => {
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
        await api.updateUser({
          id: editing._id,
          name: name.trim(),
          phone: phone.trim(),
          role,
          active,
          password: password.trim() || undefined,
        });
        showToast('User updated', 'success');
      } else {
        await api.createUser({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password: password.trim(),
          role,
        });
        showToast('User created', 'success');
      }
      triggerHaptic('success');
      setModalOpen(false);
      await loadUsers();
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
        setModalOpen(false);
        showToast('User removed', 'info');
        await loadUsers();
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
      <SafeAreaView style={styles.safe}>
        <GEmptyState
          icon="lock"
          title="Admin access only"
          subtitle="Only Admins can create and manage user accounts."
          action={<GButton label="Go Back" onPress={() => router.back()} />}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.appBar}>
        <Pressable onPress={() => router.back()} style={styles.navBtn} hitSlop={8}>
          <MaterialIcons name="arrow-back" size={22} color={GoogleTheme.onSurface} />
        </Pressable>
        <Text style={styles.appBarTitle}>Team & Users</Text>
        <Pressable onPress={openCreate} style={styles.addBtn}>
          <MaterialIcons name="add" size={18} color={GoogleTheme.primary} />
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      <FlatList
        data={users}
        keyExtractor={(item) => item._id}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadUsers}
            colors={[GoogleTheme.primary]}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => openEdit(item)}
            style={({ pressed }) => [
              styles.row,
              pressed && { backgroundColor: GoogleTheme.canvas },
            ]}
          >
            <View
              style={[
                styles.avatar,
                item.role === 'admin' && { backgroundColor: GoogleTheme.primaryContainer },
              ]}
            >
              <Text
                style={[
                  styles.avatarText,
                  item.role === 'admin' && { color: GoogleTheme.primary },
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
                {item.email} · {item.role === 'admin' ? 'Admin' : 'Staff'}
                {!item.active ? ' · Disabled' : ''}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={GoogleTheme.outline} />
          </Pressable>
        )}
      />

      <GModalSheet
        visible={modalOpen}
        title={editing ? 'Edit User' : 'Create User'}
        onClose={() => setModalOpen(false)}
      >
        <GTextField
          label="Full Name"
          placeholder="Rahim Uddin"
          value={name}
          onChangeText={setName}
        />
        {!editing ? (
          <GTextField
            label="Email"
            placeholder="rahim@company.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />
        ) : null}
        <GTextField
          label="Phone (optional)"
          placeholder="01712345678"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
        />
        <GTextField
          label={editing ? 'New Password (optional)' : 'Password'}
          placeholder={editing ? 'Leave blank to keep current' : 'Min 4 characters'}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        <Text style={styles.fieldLbl}>Role</Text>
        <View style={styles.chipRow}>
          <GChip
            label="Staff Agent"
            selected={role === 'user'}
            onPress={() => setRole('user')}
          />
          <GChip
            label="Admin"
            selected={role === 'admin'}
            onPress={() => setRole('admin')}
          />
        </View>

        {editing && editing._id !== user?._id ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLbl}>Account active</Text>
            <Switch
              value={active}
              onValueChange={setActive}
              trackColor={{
                false: GoogleTheme.outline,
                true: GoogleTheme.primaryContainer,
              }}
              thumbColor={active ? GoogleTheme.primary : '#f4f3f4'}
            />
          </View>
        ) : null}

        <GButton
          label={editing ? 'Save Changes' : 'Create Account'}
          loading={saving}
          onPress={handleSave}
          style={{ marginTop: 14 }}
        />

        {editing && editing._id !== user?._id ? (
          <GButton
            label="Delete User"
            variant="text"
            onPress={handleDelete}
            style={{ marginTop: 6 }}
          />
        ) : null}
      </GModalSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: GoogleTheme.background,
  },
  appBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: GoogleTheme.divider,
    gap: 8,
  },
  navBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appBarTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: GoogleTheme.onSurface,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: GoogleTheme.primaryContainer,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: GoogleTheme.primary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
  },
  separator: {
    height: 1,
    backgroundColor: GoogleTheme.divider,
    marginLeft: 74,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: GoogleTheme.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: GoogleTheme.onSurfaceVariant,
  },
  name: {
    fontSize: 15.5,
    fontWeight: '600',
    color: GoogleTheme.onSurface,
  },
  sub: {
    fontSize: 13,
    color: GoogleTheme.onSurfaceVariant,
    marginTop: 2,
  },
  fieldLbl: {
    fontSize: 12.5,
    fontWeight: '600',
    color: GoogleTheme.onSurfaceVariant,
    marginBottom: 8,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  switchLbl: {
    fontSize: 15,
    fontWeight: '500',
    color: GoogleTheme.onSurface,
  },
});
