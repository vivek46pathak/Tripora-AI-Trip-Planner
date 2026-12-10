
import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
  apiKey: 'AIzaSyArzQ6BC8ZapFnN2cOUiun-QsyhFc2FIm8',
  authDomain: 'tripora-a16ee.firebaseapp.com',
  projectId: 'tripora-a16ee',
  storageBucket: 'tripora-a16ee.firebasestorage.app',
  messagingSenderId: '858283500123',
  appId: '1:858283500123:web:4cdc7eadfba61904f2957e'
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)

export default app
