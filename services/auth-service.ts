import AsyncStorage from '@react-native-async-storage/async-storage';
import { getFirebaseAuth } from './firebase';
import { signInWithCustomToken } from 'firebase/auth';
import DebugHelper from '../utils/debugHelper';

console.log('=== CUSTOM AUTH SERVICE INITIALIZATION ===');

// Custom authentication service with proper Firebase integration
export class CustomAuthService {
  
  /**
   * Sign in with email and password using Firebase Authentication
   * This is the CORRECT flow that works in both development and production
   */
  static async signInWithEmail(email: string, password: string): Promise<{ success: boolean; user?: any; error?: string }> {
    try {
      console.log('=== FIREBASE EMAIL/PASSWORD SIGN-IN ===');
      console.log('Email:', email);
      DebugHelper.logAuth('Starting Firebase email/password sign-in', { email });
      
      // STEP 1: Sign in with Firebase Authentication directly
      console.log('Step 1: Signing in with Firebase Authentication...');
      const { signInWithEmailAndPassword } = await import('firebase/auth');
      
      const auth = await getFirebaseAuth();
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const firebaseUser = userCredential.user;
      
      console.log('✅ Firebase sign-in successful');
      console.log('Firebase UID:', firebaseUser.uid);
      console.log('Firebase email:', firebaseUser.email);
      
      // STEP 2: Get Firebase ID token
      console.log('Step 2: Getting Firebase ID token...');
      const firebaseIdToken = await firebaseUser.getIdToken();
      console.log('✅ Got Firebase ID token (length):', firebaseIdToken.length);
      console.log('Firebase ID token preview:', firebaseIdToken.substring(0, 50) + '...');
      
      DebugHelper.logAuth('Firebase authentication successful', {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        tokenLength: firebaseIdToken.length
      });
      
      // STEP 3: Send Firebase ID token to backend to get user profile
      console.log('Step 3: Sending Firebase ID token to backend...');
      const response = await fetch('https://healthreach-api.onrender.com/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          idToken: firebaseIdToken  // Send Firebase ID token, not email/password
        })
      });

      console.log('Backend response status:', response.status);
      const data = await response.json();
      console.log('Backend response data:', data);

      if (data.success && data.data?.user) {
        console.log('✅ Backend profile retrieved successfully');
        console.log('User role:', data.data.user.role);
        
        // STEP 4: Store the Firebase ID token (NOT the custom token from backend)
        // The backend returns a custom token, but we don't need it for API calls
        // We use the Firebase ID token directly for all API calls
        console.log('Step 4: Storing Firebase ID token...');
        await AsyncStorage.setItem('firebase_id_token', firebaseIdToken);
        await AsyncStorage.setItem('userToken', firebaseIdToken);
        await AsyncStorage.setItem('user_data', JSON.stringify(data.data.user));
        await AsyncStorage.setItem('userData', JSON.stringify(data.data.user));
        console.log('✅ Firebase ID token and user data stored');
        
        // Verify storage
        const verify1 = await AsyncStorage.getItem('firebase_id_token');
        const verify2 = await AsyncStorage.getItem('userToken');
        const verificationResult = {
          firebase_id_token: verify1 ? 'Stored' : 'FAILED',
          userToken: verify2 ? 'Stored' : 'FAILED',
          tokenLength: verify1?.length || 0
        };
        console.log('Token storage verification:', verificationResult);
        DebugHelper.logAuth('Token storage verified', verificationResult);
        
        return {
          success: true,
          user: {
            user_id: data.data.user.user_id,
            name: data.data.user.name,
            email: data.data.user.email,
            role: data.data.user.role,
            contact_number: data.data.user.contact_number,
            address: data.data.user.address,
            is_active: data.data.user.is_active,
            created_at: data.data.user.created_at,
            updated_at: data.data.user.updated_at,
            // Also include Firebase-style fields for compatibility
            uid: firebaseUser.uid,
            displayName: data.data.user.name,
            idToken: firebaseIdToken
          }
        };
      } else {
        console.error('❌ Backend profile retrieval failed:', data.message);
        DebugHelper.logAuth('Backend profile retrieval failed', data.message);
        return {
          success: false,
          error: data.message || 'Failed to retrieve user profile from backend'
        };
      }
    } catch (error: any) {
      console.error('❌ Sign-in error:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      DebugHelper.logAuth('Sign-in failed', { code: error.code, message: error.message });
      
      return {
        success: false,
        error: error.message || 'Authentication failed'
      };
    }
  }

  static async createUserWithEmail(email: string, password: string): Promise<{ user: any; idToken: string }> {
    try {
      console.log('=== CUSTOM AUTH REGISTRATION ===');
      
      const response = await fetch('https://healthreach-api.onrender.com/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          name: 'New User',
          email: email,
          password: password,
          password_confirmation: password,
          role: 'patient'
        })
      });

      const data = await response.json();
      
      if (data.success && data.data?.token) {
        await AsyncStorage.setItem('auth_token', data.data.token);
        await AsyncStorage.setItem('firebase_id_token', data.data.firebase_token || data.data.token);
        await AsyncStorage.setItem('user_data', JSON.stringify(data.data.user));
        
        return {
          user: data.data.user,
          idToken: data.data.firebase_token || data.data.token
        };
      } else {
        throw new Error(data.message || 'Registration failed');
      }
    } catch (error) {
      console.error('Registration Error:', error);
      throw error;
    }
  }

  static async signOut(): Promise<void> {
    try {
      console.log('=== CUSTOM AUTH SIGN-OUT ===');
      
      // Call backend logout
      const token = await AsyncStorage.getItem('firebase_id_token');
      if (token) {
        try {
          await fetch('https://healthreach-api.onrender.com/api/auth/logout', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            }
          });
        } catch (logoutError) {
          console.error('Backend logout error:', logoutError);
        }
      }
      
      // Sign out from Firebase
      try {
        const { signOut: firebaseSignOut } = await import('firebase/auth');
        const auth = await getFirebaseAuth();
        await firebaseSignOut(auth);
        console.log('Firebase sign-out successful');
      } catch (firebaseError) {
        console.error('Firebase sign-out error:', firebaseError);
      }
      
      // Clear local storage
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('firebase_id_token');
      await AsyncStorage.removeItem('user_data');
      await AsyncStorage.removeItem('userToken');
      await AsyncStorage.removeItem('userData');
      
      console.log('Sign out completed');
    } catch (error) {
      console.error('Sign Out Error:', error);
    }
  }

  static async getCurrentUser(): Promise<any | null> {
    try {
      console.log('CustomAuthService.getCurrentUser: Starting...');
      
      // First try to get the current Firebase user
      try {
        const auth = await getFirebaseAuth();
        const firebaseUser = auth.currentUser;
        
        if (firebaseUser) {
          console.log('CustomAuthService: Found Firebase user:', firebaseUser.uid);
          console.log('CustomAuthService: Firebase user has getIdToken method:', typeof firebaseUser.getIdToken === 'function');
          return firebaseUser;
        } else {
          console.log('CustomAuthService: No Firebase currentUser, using fallback');
        }
      } catch (firebaseError) {
        console.error('CustomAuthService: Error getting Firebase user:', firebaseError);
      }
      
      // CRITICAL FALLBACK for production builds where Firebase auth might not persist
      // Check all possible token storage locations
      const firebaseIdToken = await AsyncStorage.getItem('firebase_id_token');
      const userToken = await AsyncStorage.getItem('userToken');
      const authToken = await AsyncStorage.getItem('auth_token');
      const userData = await AsyncStorage.getItem('user_data');
      
      console.log('CustomAuthService: Token availability:', {
        firebase_id_token: firebaseIdToken ? 'Present' : 'NULL',
        userToken: userToken ? 'Present' : 'NULL',
        auth_token: authToken ? 'Present' : 'NULL',
        user_data: userData ? 'Present' : 'NULL'
      });
      
      // Use the first available token (should be Firebase ID token)
      const token = firebaseIdToken || userToken;
      
      if (userData && token) {
        const user = JSON.parse(userData);
        console.log('CustomAuthService: Creating mock user with stored Firebase ID token');
        return {
          ...user,
          uid: user.user_id || user.uid,
          email: user.email,
          // IMPORTANT: Return the Firebase ID token
          getIdToken: async (forceRefresh?: boolean) => {
            console.log('Mock getIdToken called, forceRefresh:', forceRefresh);
            if (forceRefresh) {
              console.log('Force refresh requested but not supported in mock user, returning stored token');
            }
            return token;
          }
        };
      }
      
      console.log('CustomAuthService: No user data or token found, returning null');
      return null;
    } catch (error) {
      console.error('CustomAuthService: Error in getCurrentUser:', error);
      return null;
    }
  }

  static async getIdToken(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem('firebase_id_token');
    } catch (error) {
      console.error('Get ID token error:', error);
      return null;
    }
  }

  static async onAuthStateChanged(callback: (user: any | null) => void) {
    // Simple implementation - check for stored user
    const user = await this.getCurrentUser();
    callback(user);
    
    // Return a dummy unsubscribe function
    return () => {};
  }

  // Google sign-in method
  static async signInWithGoogle(accessToken?: string): Promise<{ user: any; idToken: string }> {
    try {
      console.log('=== CUSTOM AUTH GOOGLE SIGN-IN ===');
      console.log('Access token provided:', !!accessToken);
      
      if (!accessToken) {
        throw new Error('Google access token is required');
      }
      
      // Send Google access token to backend for verification and user creation/login
      const response = await fetch('https://healthreach-api.onrender.com/api/auth/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          idToken: accessToken  // Backend expects 'idToken' field
        })
      });

      console.log('Google auth response status:', response.status);
      const data = await response.json();
      console.log('Google auth response data:', data);

      if (data.success && data.data?.token) {
        console.log('Google authentication successful');
        
        // IMPORTANT: Sign into Firebase with the custom token to maintain session
        const firebaseToken = data.data.firebase_token || data.data.token;
        console.log('Signing into Firebase with custom token...');
        
        try {
          const auth = await getFirebaseAuth();
          const userCredential = await signInWithCustomToken(auth, firebaseToken);
          console.log('Firebase sign-in successful:', userCredential.user.uid);
          
          // Get fresh Firebase ID token
          const freshIdToken = await userCredential.user.getIdToken();
          console.log('Fresh Firebase ID token obtained');
          
          // Store tokens in MULTIPLE keys for maximum redundancy
          await AsyncStorage.setItem('auth_token', data.data.token);
          await AsyncStorage.setItem('firebase_id_token', freshIdToken);
          await AsyncStorage.setItem('userToken', freshIdToken);
          await AsyncStorage.setItem('user_data', JSON.stringify(data.data.user));
          await AsyncStorage.setItem('userData', JSON.stringify(data.data.user));
          console.log('✅ Google tokens stored in multiple keys');
          
          console.log('Google user data:', data.data.user);
          console.log('Google user role:', data.data.user.role);
          
          return {
            user: {
              user_id: data.data.user.user_id,
              name: data.data.user.name,
              email: data.data.user.email,
              role: data.data.user.role,
              contact_number: data.data.user.contact_number,
              address: data.data.user.address,
              is_active: data.data.user.is_active,
              created_at: data.data.user.created_at,
              updated_at: data.data.user.updated_at,
              // Firebase-style fields for compatibility
              uid: data.data.user.user_id,
              displayName: data.data.user.name,
            },
            idToken: freshIdToken
          };
        } catch (firebaseError) {
          console.error('Firebase sign-in failed:', firebaseError);
          // Fallback to original token if Firebase sign-in fails
          await AsyncStorage.setItem('auth_token', data.data.token);
          await AsyncStorage.setItem('firebase_id_token', firebaseToken);
          await AsyncStorage.setItem('userToken', firebaseToken);
          await AsyncStorage.setItem('user_data', JSON.stringify(data.data.user));
          await AsyncStorage.setItem('userData', JSON.stringify(data.data.user));
          console.log('⚠️ Google tokens stored with fallback token in multiple keys');
          
          return {
            user: {
              user_id: data.data.user.user_id,
              name: data.data.user.name,
              email: data.data.user.email,
              role: data.data.user.role,
              contact_number: data.data.user.contact_number,
              address: data.data.user.address,
              is_active: data.data.user.is_active,
              created_at: data.data.user.created_at,
              updated_at: data.data.user.updated_at,
              // Firebase-style fields for compatibility
              uid: data.data.user.user_id,
              displayName: data.data.user.name,
            },
            idToken: firebaseToken
          };
        }
      } else {
        throw new Error(data.message || 'Google authentication failed');
      }
    } catch (error: any) {
      console.error('Google auth error:', error);
      throw error;
    }
  }
}

export default CustomAuthService;
