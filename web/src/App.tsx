import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from '@/components/Layout'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/lib/auth'
import { EditorPage } from '@/pages/Editor'
import { HomePage } from '@/pages/Home'
import { NotFoundPage } from '@/pages/NotFound'
import { RecipePage } from '@/pages/Recipe'
import { SignInPage } from '@/pages/SignIn'

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<HomePage />} />
            <Route path="r/:slug" element={<RecipePage />} />
            <Route path="sign-in" element={<SignInPage />} />
            <Route path="new" element={<EditorPage />} />
            <Route path="edit/:slug" element={<EditorPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster />
    </AuthProvider>
  )
}
