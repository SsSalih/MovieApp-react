import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { LibraryProvider } from "./context/LibraryContext";
import Layout, { RequireUser } from "./components/Layout";
import Home from "./pages/Home";
import Browse from "./pages/Browse";
import Details from "./pages/Details";
import Person from "./pages/Person";
import Collection from "./pages/Collection";
import Search from "./pages/Search";
import Recommend from "./pages/Recommend";
import Library from "./pages/Library";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import Auth from "./pages/Auth";
import BooksLayout from "./context/BooksContext";
import Books from "./pages/Books";
import BookAdd from "./pages/BookAdd";
import BookDetail from "./pages/BookDetail";
import FreeBooks from "./pages/FreeBooks";
import BookReader from "./pages/BookReader";

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Home /> },
      { path: "movies", element: <Browse key="movie" type="movie" /> },
      { path: "movies/search", element: <Search key="movie" type="movie" /> },
      { path: "movies/:id", element: <Details type="movie" /> },
      { path: "tvseries", element: <Browse key="tv" type="tv" /> },
      { path: "tvseries/search", element: <Search key="tv" type="tv" /> },
      { path: "tvseries/:id", element: <Details type="tv" /> },
      { path: "person/:id", element: <Person /> },
      { path: "collections/:key", element: <Collection /> },
      { path: "login", element: <Auth key="login" mode="login" /> },
      { path: "register", element: <Auth key="register" mode="register" /> },
      { path: "settings", element: <Settings /> },
      {
        element: <RequireUser />,
        children: [
          { path: "recommend", element: <Recommend /> },
          { path: "library", element: <Library /> },
          { path: "profile", element: <Profile /> },
          {
            path: "books",
            element: <BooksLayout />,
            children: [
              { index: true, element: <Books /> },
              { path: "add", element: <BookAdd /> },
              { path: "free", element: <FreeBooks /> },
              { path: "read/:source", element: <BookReader /> },
              { path: ":id", element: <BookDetail /> },
            ],
          },
        ],
      },
      { path: "favorites", element: <Navigate to="/library?tab=liked" replace /> },
      { path: "watchlist", element: <Navigate to="/library?tab=watchlist" replace /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

export default function App() {
  return (
    <LibraryProvider>
      <RouterProvider router={router} />
    </LibraryProvider>
  );
}
